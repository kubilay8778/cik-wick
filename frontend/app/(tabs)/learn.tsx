import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Modal,
  FlatList,
  RefreshControl,
  Dimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';

const { width } = Dimensions.get('window');

const COLORS = {
  primary: '#1B4D3E',
  secondary: '#C9A227',
  background: '#0D1B2A',
  card: '#1B2838',
  cardLight: '#243447',
  text: '#FFFFFF',
  textSecondary: '#A0AEC0',
  accent: '#2E8B57',
  arabic: '#E8D5B7',
  success: '#4CAF50',
  progress: '#4A90A4',
};

const API_BASE = process.env.EXPO_PUBLIC_BACKEND_URL || '';

interface JuzInfo {
  juz: number;
  name: string;
  arabic: string;
  start_surah: number;
  start_ayah: number;
  end_surah: number;
  end_ayah: number;
}

interface JuzProgress {
  juz_number: number;
  ayahs_read: number;
  last_ayah: number;
  completed: boolean;
  percentage?: number;
}

interface Ayah {
  number: number;
  numberInSurah: number;
  surah_number: number;
  surah_name: string;
  surah_arabic: string;
  page: number;
  arabic: string;
  english: string;
  turkish: string;
}

interface LearningStats {
  total_ayahs_read: number;
  completed_juz: number;
  current_streak: number;
  overall_percentage: number;
}

export default function LearnScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [juzList, setJuzList] = useState<JuzInfo[]>([]);
  const [progress, setProgress] = useState<Record<number, JuzProgress>>({});
  const [stats, setStats] = useState<LearningStats | null>(null);
  const [deviceId, setDeviceId] = useState<string>('');
  const [bookmark, setBookmark] = useState<any>(null);
  
  // Reading modal state
  const [showReadingModal, setShowReadingModal] = useState(false);
  const [selectedJuz, setSelectedJuz] = useState<number | null>(null);
  const [juzContent, setJuzContent] = useState<Ayah[]>([]);
  const [loadingContent, setLoadingContent] = useState(false);
  const [readAyahs, setReadAyahs] = useState<Set<number>>(new Set());
  const [showTranslation, setShowTranslation] = useState<'none' | 'english' | 'turkish'>('english');
  
  const flatListRef = useRef<FlatList>(null);
  const startTimeRef = useRef<number>(0);

  useEffect(() => {
    initializeAndLoad();
  }, []);

  const initializeAndLoad = async () => {
    // Get device ID
    let id = await AsyncStorage.getItem('deviceId');
    if (!id) {
      id = `device_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      await AsyncStorage.setItem('deviceId', id);
    }
    setDeviceId(id);
    
    await loadData(id);
  };

  const loadData = async (id: string) => {
    try {
      // Load juz list first
      const juzRes = await axios.get(`${API_BASE}/api/quran-learning/juz-list`, { timeout: 15000 });
      console.log('Juz list loaded:', juzRes.data.juz_list?.length);
      setJuzList(juzRes.data.juz_list || []);
      
      // Then load progress and bookmark
      try {
        const progressRes = await axios.get(`${API_BASE}/api/quran-learning/progress/${id}`, { timeout: 15000 });
        setProgress(progressRes.data.juz_progress || {});
        setStats({
          total_ayahs_read: progressRes.data.total_ayahs_read || 0,
          completed_juz: progressRes.data.completed_juz || 0,
          current_streak: progressRes.data.current_streak || 0,
          overall_percentage: progressRes.data.overall_percentage || 0
        });
      } catch (progressErr) {
        console.log('Progress not found, using defaults');
        setStats({ total_ayahs_read: 0, completed_juz: 0, current_streak: 0, overall_percentage: 0 });
      }
      
      try {
        const bookmarkRes = await axios.get(`${API_BASE}/api/quran-learning/bookmark/${id}`, { timeout: 15000 });
        setBookmark(bookmarkRes.data.bookmark);
      } catch (bookmarkErr) {
        console.log('Bookmark not found');
      }
    } catch (err) {
      console.error('Error loading learning data:', err);
      setJuzList([]);
    } finally {
      setLoading(false);
    }
  };

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadData(deviceId);
    setRefreshing(false);
  }, [deviceId]);

  const openJuzForReading = async (juzNumber: number) => {
    setSelectedJuz(juzNumber);
    setShowReadingModal(true);
    setLoadingContent(true);
    startTimeRef.current = Date.now();
    
    try {
      // Load juz content
      const response = await axios.get(
        `${API_BASE}/api/quran-learning/juz/${juzNumber}/content`,
        { timeout: 60000 }
      );
      setJuzContent(response.data.ayahs || []);
      
      // Load existing progress for this juz
      const progressRes = await axios.get(
        `${API_BASE}/api/quran-learning/progress/${deviceId}/juz/${juzNumber}`,
        { timeout: 15000 }
      );
      setReadAyahs(new Set(progressRes.data.ayahs_read || []));
      
      // Scroll to last position if available
      if (progressRes.data.last_ayah > 0) {
        setTimeout(() => {
          const index = response.data.ayahs?.findIndex(
            (a: Ayah) => a.number === progressRes.data.last_ayah
          );
          if (index && index > 0) {
            flatListRef.current?.scrollToIndex({ index, animated: true });
          }
        }, 500);
      }
    } catch (err) {
      console.error('Error loading juz content:', err);
    } finally {
      setLoadingContent(false);
    }
  };

  const markAyahAsRead = async (ayahNumber: number) => {
    const newReadAyahs = new Set(readAyahs);
    if (newReadAyahs.has(ayahNumber)) {
      newReadAyahs.delete(ayahNumber);
    } else {
      newReadAyahs.add(ayahNumber);
    }
    setReadAyahs(newReadAyahs);
  };

  const saveProgress = async () => {
    if (!selectedJuz || !deviceId) return;
    
    const readList = Array.from(readAyahs);
    const lastAyah = readList.length > 0 ? Math.max(...readList) : 0;
    const totalAyahs = juzContent.length;
    const isCompleted = readList.length >= totalAyahs * 0.95; // 95% to mark as complete
    
    try {
      // Update progress
      await axios.post(`${API_BASE}/api/quran-learning/progress/update`, {
        device_id: deviceId,
        juz_number: selectedJuz,
        ayahs_read: readList,
        last_ayah: lastAyah,
        completed: isCompleted
      });
      
      // Record session
      const durationMinutes = Math.round((Date.now() - startTimeRef.current) / 60000);
      if (durationMinutes > 0) {
        await axios.post(`${API_BASE}/api/quran-learning/session/record`, {
          device_id: deviceId,
          juz_number: selectedJuz,
          duration_minutes: durationMinutes,
          ayahs_read: readList.length
        });
      }
      
      // Save bookmark
      const currentAyah = juzContent.find(a => a.number === lastAyah);
      if (currentAyah) {
        await axios.post(
          `${API_BASE}/api/quran-learning/bookmark?device_id=${deviceId}&juz_number=${selectedJuz}&ayah_number=${lastAyah}&surah_name=${currentAyah.surah_name}`
        );
      }
      
      // Refresh data
      await loadData(deviceId);
    } catch (err) {
      console.error('Error saving progress:', err);
    }
  };

  const closeReadingModal = async () => {
    await saveProgress();
    setShowReadingModal(false);
    setSelectedJuz(null);
    setJuzContent([]);
    setReadAyahs(new Set());
  };

  const getJuzProgress = (juzNumber: number): number => {
    const p = progress[juzNumber];
    if (!p) return 0;
    if (p.completed) return 100;
    // Estimate based on ayahs read vs average (~200 per juz)
    return Math.min(Math.round((p.ayahs_read / 200) * 100), 99);
  };

  const renderJuzItem = (juz: JuzInfo) => {
    const progressPercent = getJuzProgress(juz.juz);
    const isCompleted = progress[juz.juz]?.completed;
    const isContinue = bookmark?.juz_number === juz.juz;
    
    return (
      <TouchableOpacity
        key={juz.juz}
        style={[styles.juzCard, isContinue && styles.juzCardHighlight]}
        onPress={() => openJuzForReading(juz.juz)}
      >
        <View style={styles.juzHeader}>
          <View style={[styles.juzNumber, isCompleted && styles.juzNumberCompleted]}>
            {isCompleted ? (
              <Ionicons name="checkmark" size={18} color={COLORS.text} />
            ) : (
              <Text style={styles.juzNumberText}>{juz.juz}</Text>
            )}
          </View>
          {isContinue && (
            <View style={styles.continueBadge}>
              <Text style={styles.continueBadgeText}>Continue</Text>
            </View>
          )}
        </View>
        
        <Text style={styles.juzArabic}>{String(juz.arabic || 'الم')}</Text>
        <Text style={styles.juzName}>{String(juz.name || 'Juz Name')}</Text>
        <Text style={styles.juzRange}>
          {String(juz.start_surah || '?')}:{String(juz.start_ayah || '?')} → {String(juz.end_surah || '?')}:{String(juz.end_ayah || '?')}
        </Text>
        
        {/* Progress Bar */}
        <View style={styles.progressBar}>
          <View style={[styles.progressFill, { width: `${progressPercent}%` }]} />
        </View>
        <Text style={styles.progressText}>{progressPercent}% complete</Text>
      </TouchableOpacity>
    );
  };

  const renderAyahItem = ({ item, index }: { item: Ayah; index: number }) => {
    const isRead = readAyahs.has(item.number);
    const showSurahHeader = index === 0 || juzContent[index - 1]?.surah_number !== item.surah_number;
    
    return (
      <View>
        {showSurahHeader && (
          <View style={styles.surahHeader}>
            <Text style={styles.surahHeaderArabic}>{item.surah_arabic}</Text>
            <Text style={styles.surahHeaderName}>{item.surah_name}</Text>
          </View>
        )}
        
        <TouchableOpacity
          style={[styles.ayahCard, isRead && styles.ayahCardRead]}
          onPress={() => markAyahAsRead(item.number)}
          activeOpacity={0.7}
        >
          <View style={styles.ayahTopRow}>
            <View style={[styles.ayahBadge, isRead && styles.ayahBadgeRead]}>
              {isRead ? (
                <Ionicons name="checkmark" size={14} color={COLORS.text} />
              ) : (
                <Text style={styles.ayahBadgeText}>{item.numberInSurah}</Text>
              )}
            </View>
            <Text style={styles.ayahMeta}>Page {item.page}</Text>
          </View>
          
          <Text style={styles.ayahArabic}>{item.arabic}</Text>
          
          {showTranslation === 'english' && (
            <Text style={styles.ayahTranslation}>{item.english}</Text>
          )}
          {showTranslation === 'turkish' && (
            <Text style={styles.ayahTranslation}>{item.turkish}</Text>
          )}
          
          {!isRead && (
            <Text style={styles.tapHint}>Tap to mark as read</Text>
          )}
        </TouchableOpacity>
      </View>
    );
  };

  if (loading) {
    return (
      <View style={[styles.container, styles.centered]}>
        <ActivityIndicator size="large" color={COLORS.secondary} />
        <Text style={styles.loadingText}>Loading your learning journey...</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={COLORS.secondary}
          />
        }
      >
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.title}>Learn Quran</Text>
          <Text style={styles.subtitle}>Step by step, Juz by Juz</Text>
        </View>

        {/* Stats Card */}
        {stats && (
          <View style={styles.statsCard}>
            <View style={styles.statsRow}>
              <View style={styles.statItem}>
                <Ionicons name="flame" size={24} color="#FF6B6B" />
                <Text style={styles.statValue}>{stats.current_streak}</Text>
                <Text style={styles.statLabel}>Day Streak</Text>
              </View>
              <View style={styles.statItem}>
                <Ionicons name="book" size={24} color={COLORS.secondary} />
                <Text style={styles.statValue}>{stats.completed_juz}/30</Text>
                <Text style={styles.statLabel}>Juz Complete</Text>
              </View>
              <View style={styles.statItem}>
                <Ionicons name="checkmark-circle" size={24} color={COLORS.success} />
                <Text style={styles.statValue}>{stats.overall_percentage}%</Text>
                <Text style={styles.statLabel}>Overall</Text>
              </View>
            </View>
            
            {/* Overall Progress */}
            <View style={styles.overallProgress}>
              <View style={styles.overallProgressBar}>
                <View style={[styles.overallProgressFill, { width: `${stats.overall_percentage}%` }]} />
              </View>
            </View>
          </View>
        )}

        {/* Continue Reading */}
        {bookmark && (
          <TouchableOpacity
            style={styles.continueCard}
            onPress={() => openJuzForReading(bookmark.juz_number)}
          >
            <Ionicons name="play-circle" size={32} color={COLORS.secondary} />
            <View style={styles.continueInfo}>
              <Text style={styles.continueTitle}>Continue Reading</Text>
              <Text style={styles.continueSubtitle}>
                Juz {bookmark.juz_number} • {bookmark.surah_name}
              </Text>
            </View>
            <Ionicons name="arrow-forward" size={20} color={COLORS.secondary} />
          </TouchableOpacity>
        )}

        {/* Beginner Guide */}
        <View style={styles.guideCard}>
          <Ionicons name="school" size={24} color={COLORS.secondary} />
          <View style={styles.guideContent}>
            <Text style={styles.guideTitle}>New to Quran?</Text>
            <Text style={styles.guideText}>
              Start with Juz 30 (Amma) - it contains shorter surahs perfect for beginners.
              Tap any Juz to start reading!
            </Text>
          </View>
        </View>

        {/* Juz Grid */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>All 30 Juz</Text>
          <Text style={styles.sectionSubtitle}>Tap to start reading</Text>
        </View>
        
        <View style={styles.juzGrid}>
          {juzList.map(juz => renderJuzItem(juz))}
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* Reading Modal */}
      <Modal
        visible={showReadingModal}
        animationType="slide"
        onRequestClose={closeReadingModal}
      >
        <SafeAreaView style={styles.readingContainer}>
          {/* Reading Header */}
          <View style={styles.readingHeader}>
            <TouchableOpacity onPress={closeReadingModal} style={styles.closeButton}>
              <Ionicons name="arrow-back" size={24} color={COLORS.text} />
            </TouchableOpacity>
            
            <View style={styles.readingTitleContainer}>
              <Text style={styles.readingTitle}>
                Juz {selectedJuz}
              </Text>
              <Text style={styles.readingSubtitle}>
                {readAyahs.size} / {juzContent.length} ayahs read
              </Text>
            </View>
            
            {/* Translation Toggle */}
            <View style={styles.translationToggle}>
              <TouchableOpacity
                style={[styles.transBtn, showTranslation === 'none' && styles.transBtnActive]}
                onPress={() => setShowTranslation('none')}
              >
                <Text style={styles.transBtnText}>ع</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.transBtn, showTranslation === 'english' && styles.transBtnActive]}
                onPress={() => setShowTranslation('english')}
              >
                <Text style={styles.transBtnText}>EN</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.transBtn, showTranslation === 'turkish' && styles.transBtnActive]}
                onPress={() => setShowTranslation('turkish')}
              >
                <Text style={styles.transBtnText}>TR</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Progress Bar */}
          <View style={styles.readingProgressContainer}>
            <View style={styles.readingProgressBar}>
              <View 
                style={[
                  styles.readingProgressFill, 
                  { width: `${juzContent.length > 0 ? (readAyahs.size / juzContent.length) * 100 : 0}%` }
                ]} 
              />
            </View>
          </View>

          {/* Ayahs List */}
          {loadingContent ? (
            <View style={styles.centered}>
              <ActivityIndicator size="large" color={COLORS.secondary} />
              <Text style={styles.loadingText}>Loading Juz content...</Text>
            </View>
          ) : (
            <FlatList
              ref={flatListRef}
              data={juzContent}
              keyExtractor={(item) => item.number.toString()}
              renderItem={renderAyahItem}
              contentContainerStyle={styles.ayahsList}
              showsVerticalScrollIndicator={false}
              initialNumToRender={10}
              maxToRenderPerBatch={10}
              windowSize={5}
              onScrollToIndexFailed={() => {}}
            />
          )}

          {/* Save Button */}
          <View style={styles.saveButtonContainer}>
            <TouchableOpacity style={styles.saveButton} onPress={closeReadingModal}>
              <Ionicons name="bookmark" size={20} color={COLORS.text} />
              <Text style={styles.saveButtonText}>Save & Exit</Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    color: COLORS.text,
    marginTop: 16,
    fontSize: 16,
  },
  scrollView: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 16,
  },
  title: {
    color: COLORS.text,
    fontSize: 28,
    fontWeight: '700',
  },
  subtitle: {
    color: COLORS.secondary,
    fontSize: 14,
    marginTop: 2,
  },
  statsCard: {
    backgroundColor: COLORS.primary,
    marginHorizontal: 16,
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
  },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  statItem: {
    alignItems: 'center',
  },
  statValue: {
    color: COLORS.text,
    fontSize: 24,
    fontWeight: '700',
    marginTop: 8,
  },
  statLabel: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 4,
  },
  overallProgress: {
    marginTop: 20,
  },
  overallProgressBar: {
    height: 8,
    backgroundColor: COLORS.background,
    borderRadius: 4,
    overflow: 'hidden',
  },
  overallProgressFill: {
    height: '100%',
    backgroundColor: COLORS.secondary,
    borderRadius: 4,
  },
  continueCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.card,
    marginHorizontal: 16,
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: COLORS.secondary,
  },
  continueInfo: {
    flex: 1,
    marginLeft: 12,
  },
  continueTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '600',
  },
  continueSubtitle: {
    color: COLORS.textSecondary,
    fontSize: 13,
    marginTop: 2,
  },
  guideCard: {
    flexDirection: 'row',
    backgroundColor: COLORS.cardLight,
    marginHorizontal: 16,
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
  },
  guideContent: {
    flex: 1,
    marginLeft: 12,
  },
  guideTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '600',
  },
  guideText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 4,
  },
  sectionHeader: {
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  sectionTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '700',
  },
  sectionSubtitle: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  juzGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 12,
  },
  juzCard: {
    width: (width - 48) / 2,
    backgroundColor: COLORS.card,
    borderRadius: 12,
    padding: 14,
    margin: 6,
    minHeight: 160,
    alignItems: 'center',
  },
  juzCardHighlight: {
    borderWidth: 2,
    borderColor: COLORS.secondary,
  },
  juzHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  juzNumber: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  juzNumberCompleted: {
    backgroundColor: COLORS.success,
  },
  juzNumberText: {
    color: COLORS.secondary,
    fontSize: 14,
    fontWeight: '700',
  },
  continueBadge: {
    backgroundColor: COLORS.secondary,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  continueBadgeText: {
    color: COLORS.background,
    fontSize: 9,
    fontWeight: '600',
  },
  juzArabic: {
    color: COLORS.arabic,
    fontSize: 20,
    textAlign: 'center',
    marginBottom: 4,
  },
  juzName: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  juzRange: {
    color: COLORS.textSecondary,
    fontSize: 9,
    textAlign: 'center',
    marginTop: 4,
  },
  progressBar: {
    height: 4,
    backgroundColor: COLORS.background,
    borderRadius: 2,
    marginTop: 10,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: COLORS.progress,
    borderRadius: 2,
  },
  progressText: {
    color: COLORS.textSecondary,
    fontSize: 10,
    textAlign: 'center',
    marginTop: 4,
  },
  // Reading Modal Styles
  readingContainer: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  readingHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.card,
  },
  closeButton: {
    padding: 4,
  },
  readingTitleContainer: {
    flex: 1,
    marginLeft: 12,
  },
  readingTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '700',
  },
  readingSubtitle: {
    color: COLORS.textSecondary,
    fontSize: 12,
  },
  translationToggle: {
    flexDirection: 'row',
  },
  transBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    marginLeft: 4,
  },
  transBtnActive: {
    backgroundColor: COLORS.primary,
  },
  transBtnText: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '600',
  },
  readingProgressContainer: {
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  readingProgressBar: {
    height: 4,
    backgroundColor: COLORS.card,
    borderRadius: 2,
    overflow: 'hidden',
  },
  readingProgressFill: {
    height: '100%',
    backgroundColor: COLORS.success,
    borderRadius: 2,
  },
  ayahsList: {
    padding: 16,
    paddingBottom: 100,
  },
  surahHeader: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    alignItems: 'center',
  },
  surahHeaderArabic: {
    color: COLORS.arabic,
    fontSize: 24,
  },
  surahHeaderName: {
    color: COLORS.text,
    fontSize: 14,
    marginTop: 4,
  },
  ayahCard: {
    backgroundColor: COLORS.card,
    borderRadius: 12,
    padding: 16,
    marginBottom: 10,
  },
  ayahCardRead: {
    backgroundColor: COLORS.primary + '40',
    borderLeftWidth: 3,
    borderLeftColor: COLORS.success,
  },
  ayahTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  ayahBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: COLORS.cardLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  ayahBadgeRead: {
    backgroundColor: COLORS.success,
  },
  ayahBadgeText: {
    color: COLORS.secondary,
    fontSize: 11,
    fontWeight: '700',
  },
  ayahMeta: {
    color: COLORS.textSecondary,
    fontSize: 11,
  },
  ayahArabic: {
    color: COLORS.arabic,
    fontSize: 24,
    textAlign: 'right',
    lineHeight: 42,
  },
  ayahTranslation: {
    color: COLORS.textSecondary,
    fontSize: 14,
    lineHeight: 22,
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.cardLight,
  },
  tapHint: {
    color: COLORS.textSecondary,
    fontSize: 11,
    textAlign: 'center',
    marginTop: 12,
    fontStyle: 'italic',
  },
  saveButtonContainer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: 16,
    backgroundColor: COLORS.background,
    borderTopWidth: 1,
    borderTopColor: COLORS.card,
  },
  saveButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primary,
    paddingVertical: 14,
    borderRadius: 12,
  },
  saveButtonText: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 8,
  },
});
