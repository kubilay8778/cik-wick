import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Keyboard,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';

const COLORS = {
  primary: '#1B4D3E',
  secondary: '#C9A227',
  background: '#0D1B2A',
  card: '#1B2838',
  cardLight: '#243447',
  text: '#FFFFFF',
  textSecondary: '#A0AEC0',
  accent: '#2E8B57',
  userBubble: '#1B4D3E',
  assistantBubble: '#243447',
  arabic: '#E8D5B7',
};

const API_BASE = process.env.EXPO_PUBLIC_BACKEND_URL || '';

interface Message {
  role: 'user' | 'assistant';
  content: string;
  timestamp?: string;
}

// Suggested questions for users
const SUGGESTED_QUESTIONS = [
  "How do I perform Wudu correctly?",
  "What are the pillars of Islam?",
  "What is the meaning of Ayatul Kursi?",
  "How many rakats in each prayer?",
  "What breaks the fast in Ramadan?",
  "What is the significance of Laylatul Qadr?",
];

export default function AssistantScreen() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [deviceId, setDeviceId] = useState<string>('');
  const flatListRef = useRef<FlatList>(null);

  useEffect(() => {
    initializeChat();
  }, []);

  const initializeChat = async () => {
    // Get or create device ID
    let id = await AsyncStorage.getItem('deviceId');
    if (!id) {
      id = `device_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      await AsyncStorage.setItem('deviceId', id);
    }
    setDeviceId(id);

    // Check for existing session
    const savedSessionId = await AsyncStorage.getItem('currentChatSession');
    if (savedSessionId) {
      setSessionId(savedSessionId);
      await loadChatHistory(savedSessionId);
    } else {
      // Add welcome message
      setMessages([{
        role: 'assistant',
        content: `بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ

Assalamu Alaikum! Welcome to the Islamic Knowledge Assistant.

I'm here to help you learn about Islam based on authentic sources including the Quran, Hadith, and classical scholarly works.

**I can help with:**
• Questions about Islamic practices (prayer, fasting, Hajj, Zakat)
• Quran interpretation and meanings
• Hadith explanations
• Islamic history and prophets
• Islamic ethics and manners
• Duas and supplications

**Please note:**
• I provide educational information only
• For specific fatwas, please consult a qualified local scholar
• I do not answer political, medical, legal, or personal advice questions

How may I assist you today?`,
        timestamp: new Date().toISOString()
      }]);
    }
  };

  const loadChatHistory = async (sid: string) => {
    try {
      const response = await axios.get(`${API_BASE}/api/islamic-ai/history/${sid}`, {
        timeout: 10000
      });
      if (response.data.messages && response.data.messages.length > 0) {
        setMessages(response.data.messages);
      }
    } catch (err) {
      console.error('Error loading chat history:', err);
    }
  };

  const sendMessage = async () => {
    if (!inputText.trim() || loading) return;

    const userMessage = inputText.trim();
    setInputText('');
    Keyboard.dismiss();

    // Add user message to UI immediately
    const newUserMessage: Message = {
      role: 'user',
      content: userMessage,
      timestamp: new Date().toISOString()
    };
    setMessages(prev => [...prev, newUserMessage]);
    setLoading(true);

    try {
      const response = await axios.post(`${API_BASE}/api/islamic-ai/chat`, {
        device_id: deviceId,
        message: userMessage,
        session_id: sessionId
      }, { timeout: 60000 });

      // Save session ID
      const newSessionId = response.data.session_id;
      if (newSessionId !== sessionId) {
        setSessionId(newSessionId);
        await AsyncStorage.setItem('currentChatSession', newSessionId);
      }

      // Add assistant response
      const assistantMessage: Message = {
        role: 'assistant',
        content: response.data.response,
        timestamp: new Date().toISOString()
      };
      setMessages(prev => [...prev, assistantMessage]);

    } catch (err: any) {
      console.error('Error sending message:', err);
      const errorMessage: Message = {
        role: 'assistant',
        content: 'I apologize, but I encountered an error processing your question. Please try again. والله أعلم',
        timestamp: new Date().toISOString()
      };
      setMessages(prev => [...prev, errorMessage]);
    } finally {
      setLoading(false);
    }
  };

  const startNewChat = async () => {
    setSessionId(null);
    await AsyncStorage.removeItem('currentChatSession');
    setMessages([{
      role: 'assistant',
      content: `بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ

Assalamu Alaikum! How may I assist you with Islamic knowledge today?`,
      timestamp: new Date().toISOString()
    }]);
  };

  const askSuggestedQuestion = (question: string) => {
    setInputText(question);
  };

  const renderMessage = ({ item, index }: { item: Message; index: number }) => {
    const isUser = item.role === 'user';
    
    return (
      <View style={[
        styles.messageContainer,
        isUser ? styles.userMessageContainer : styles.assistantMessageContainer
      ]}>
        {!isUser && (
          <View style={styles.assistantAvatar}>
            <Ionicons name="sparkles" size={16} color={COLORS.secondary} />
          </View>
        )}
        <View style={[
          styles.messageBubble,
          isUser ? styles.userBubble : styles.assistantBubble
        ]}>
          <Text style={[
            styles.messageText,
            isUser ? styles.userMessageText : styles.assistantMessageText
          ]}>
            {item.content}
          </Text>
        </View>
      </View>
    );
  };

  const renderSuggestions = () => {
    if (messages.length > 1) return null;
    
    return (
      <View style={styles.suggestionsContainer}>
        <Text style={styles.suggestionsTitle}>Try asking:</Text>
        <View style={styles.suggestionsGrid}>
          {SUGGESTED_QUESTIONS.map((question, index) => (
            <TouchableOpacity
              key={index}
              style={styles.suggestionChip}
              onPress={() => askSuggestedQuestion(question)}
            >
              <Text style={styles.suggestionText}>{question}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={styles.headerIcon}>
            <Ionicons name="sparkles" size={24} color={COLORS.secondary} />
          </View>
          <View>
            <Text style={styles.headerTitle}>Islamic Assistant</Text>
            <Text style={styles.headerSubtitle}>Ask about Islam</Text>
          </View>
        </View>
        <TouchableOpacity style={styles.newChatButton} onPress={startNewChat}>
          <Ionicons name="add-circle-outline" size={24} color={COLORS.secondary} />
        </TouchableOpacity>
      </View>

      {/* Chat Messages */}
      <KeyboardAvoidingView 
        style={styles.chatContainer}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
      >
        <FlatList
          ref={flatListRef}
          data={messages}
          keyExtractor={(item, index) => `${item.role}-${index}`}
          renderItem={renderMessage}
          contentContainerStyle={styles.messagesList}
          showsVerticalScrollIndicator={false}
          onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
          ListFooterComponent={
            <>
              {loading && (
                <View style={styles.loadingContainer}>
                  <View style={styles.assistantAvatar}>
                    <Ionicons name="sparkles" size={16} color={COLORS.secondary} />
                  </View>
                  <View style={styles.typingIndicator}>
                    <ActivityIndicator size="small" color={COLORS.secondary} />
                    <Text style={styles.typingText}>Thinking...</Text>
                  </View>
                </View>
              )}
              {renderSuggestions()}
            </>
          }
        />

        {/* Input Area */}
        <View style={styles.inputContainer}>
          <View style={styles.inputWrapper}>
            <TextInput
              style={styles.textInput}
              placeholder="Ask about Islamic knowledge..."
              placeholderTextColor={COLORS.textSecondary}
              value={inputText}
              onChangeText={setInputText}
              multiline
              maxLength={1000}
              editable={!loading}
            />
            <TouchableOpacity
              style={[
                styles.sendButton,
                (!inputText.trim() || loading) && styles.sendButtonDisabled
              ]}
              onPress={sendMessage}
              disabled={!inputText.trim() || loading}
            >
              <Ionicons 
                name="send" 
                size={20} 
                color={inputText.trim() && !loading ? COLORS.text : COLORS.textSecondary} 
              />
            </TouchableOpacity>
          </View>
          <Text style={styles.disclaimer}>
            Educational information only. Consult scholars for specific rulings.
          </Text>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.card,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  headerTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '700',
  },
  headerSubtitle: {
    color: COLORS.textSecondary,
    fontSize: 12,
  },
  newChatButton: {
    padding: 8,
  },
  chatContainer: {
    flex: 1,
  },
  messagesList: {
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  messageContainer: {
    flexDirection: 'row',
    marginBottom: 16,
    maxWidth: '85%',
  },
  userMessageContainer: {
    alignSelf: 'flex-end',
  },
  assistantMessageContainer: {
    alignSelf: 'flex-start',
  },
  assistantAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: COLORS.card,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
    marginTop: 4,
  },
  messageBubble: {
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
    maxWidth: '100%',
  },
  userBubble: {
    backgroundColor: COLORS.userBubble,
    borderBottomRightRadius: 4,
  },
  assistantBubble: {
    backgroundColor: COLORS.assistantBubble,
    borderBottomLeftRadius: 4,
  },
  messageText: {
    fontSize: 15,
    lineHeight: 22,
  },
  userMessageText: {
    color: COLORS.text,
  },
  assistantMessageText: {
    color: COLORS.text,
  },
  loadingContainer: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    marginBottom: 16,
  },
  typingIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.assistantBubble,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  typingText: {
    color: COLORS.textSecondary,
    marginLeft: 8,
    fontSize: 14,
  },
  suggestionsContainer: {
    marginTop: 16,
    paddingBottom: 16,
  },
  suggestionsTitle: {
    color: COLORS.textSecondary,
    fontSize: 14,
    marginBottom: 12,
  },
  suggestionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -4,
  },
  suggestionChip: {
    backgroundColor: COLORS.card,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 10,
    margin: 4,
    borderWidth: 1,
    borderColor: COLORS.primary,
  },
  suggestionText: {
    color: COLORS.text,
    fontSize: 13,
  },
  inputContainer: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.card,
    backgroundColor: COLORS.background,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    backgroundColor: COLORS.card,
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  textInput: {
    flex: 1,
    color: COLORS.text,
    fontSize: 16,
    maxHeight: 100,
    paddingVertical: 8,
  },
  sendButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
  },
  sendButtonDisabled: {
    backgroundColor: COLORS.cardLight,
  },
  disclaimer: {
    color: COLORS.textSecondary,
    fontSize: 10,
    textAlign: 'center',
    marginTop: 8,
  },
});
