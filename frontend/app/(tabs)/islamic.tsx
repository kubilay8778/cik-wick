import React, { useState, useEffect, useCallback } from 'react';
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
  Vibration,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';
import * as Haptics from 'expo-haptics';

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
};

const API_BASE = process.env.EXPO_PUBLIC_BACKEND_URL || '';

interface DhikrType {
  id: string;
  arabic: string;
  transliteration: string;
  en: string;
  tr: string;
  default_target: number;
}

interface Hadith {
  id: number;
  arabic: string;
  english: string;
  turkish: string;
  source: string;
  narrator: string;
  date: string;
}

interface AsmaName {
  number: number;
  arabic: string;
  transliteration: string;
  en: string;
  tr: string;
  meaning_en: string;
  meaning_tr: string;
}

export default function IslamicScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [dailyHadith, setDailyHadith] = useState<Hadith | null>(null);
  const [dhikrTypes, setDhikrTypes] = useState<DhikrType[]>([]);
  const [asmaNames, setAsmaNames] = useState<AsmaName[]>([]);
  
  // Dhikr Counter State
  const [showDhikrModal, setShowDhikrModal] = useState(false);
  const [selectedDhikr, setSelectedDhikr] = useState<DhikrType | null>(null);
  const [dhikrCount, setDhikrCount] = useState(0);
  const [dhikrTarget, setDhikrTarget] = useState(33);
  
  // Asma Modal State
  const [showAsmaModal, setShowAsmaModal] = useState(false);
  const [selectedAsma, setSelectedAsma] = useState<AsmaName | null>(null);
  
  // Device ID for tracking
  const [deviceId, setDeviceId] = useState<string>('');

  useEffect(() => {
    initializeDeviceId();
    loadData();
  }, []);

  const initializeDeviceId = async () => {
    let id = await AsyncStorage.getItem('deviceId');
    if (!id) {
      id = `device_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      await AsyncStorage.setItem('deviceId', id);
    }
    setDeviceId(id);
  };

  const loadData = async () => {
    try {
      const [hadithRes, dhikrRes, asmaRes] = await Promise.all([
        axios.get(`${API_BASE}/api/hadith/daily`, { timeout: 15000 }),
        axios.get(`${API_BASE}/api/dhikr/types`, { timeout: 15000 }),
        axios.get(`${API_BASE}/api/asma-ul-husna`, { timeout: 15000 }),
      ]);
      
      setDailyHadith(hadithRes.data);
      setDhikrTypes(dhikrRes.data.types);
      setAsmaNames(asmaRes.data.names);
    } catch (err) {
      console.error('Error loading Islamic data:', err);
    } finally {
      setLoading(false);
    }
  };

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  }, []);

  const openDhikrCounter = async (dhikr: DhikrType) => {
    setSelectedDhikr(dhikr);
    setDhikrTarget(dhikr.default_target);
    
    // Load saved count for today
    try {
      const today = new Date().toISOString().split('T')[0];
      const savedCount = await AsyncStorage.getItem(`dhikr_${dhikr.id}_${today}`);
      setDhikrCount(savedCount ? parseInt(savedCount) : 0);
    } catch (err) {
      setDhikrCount(0);
    }
    
    setShowDhikrModal(true);
  };

  const incrementDhikr = async () => {
    const newCount = dhikrCount + 1;
    setDhikrCount(newCount);
    
    // Haptic feedback
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    
    // Save locally
    const today = new Date().toISOString().split('T')[0];
    await AsyncStorage.setItem(`dhikr_${selectedDhikr?.id}_${today}`, newCount.toString());
    
    // Save to server
    if (deviceId && selectedDhikr) {
      try {
        await axios.post(`${API_BASE}/api/dhikr/save`, {
          device_id: deviceId,
          dhikr_type: selectedDhikr.id,
          count: newCount,
          target: dhikrTarget
        });
      } catch (err) {
        console.error('Error saving dhikr:', err);
      }
    }
    
    // Celebrate on target completion
    if (newCount === dhikrTarget) {
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
    }
  };

  const resetDhikr = async () => {
    setDhikrCount(0);
    const today = new Date().toISOString().split('T')[0];
    await AsyncStorage.setItem(`dhikr_${selectedDhikr?.id}_${today}`, '0');
  };

  const openAsmaDetail = (name: AsmaName) => {
    setSelectedAsma(name);
    setShowAsmaModal(true);
  };

  if (loading) {
    return (
      <View style={[styles.container, styles.centered]}>
        <ActivityIndicator size="large" color={COLORS.secondary} />
        <Text style={styles.loadingText}>Loading...</Text>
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
          <Text style={styles.title}>Islamic</Text>
          <Text style={styles.subtitle}>Daily Inspiration & Dhikr</Text>
        </View>

        {/* Daily Hadith Card */}
        {dailyHadith && (
          <View style={styles.hadithCard}>
            <View style={styles.hadithHeader}>
              <Ionicons name="book" size={20} color={COLORS.secondary} />
              <Text style={styles.hadithLabel}>Hadith of the Day</Text>
            </View>
            <Text style={styles.hadithArabic}>{dailyHadith.arabic}</Text>
            <Text style={styles.hadithTranslation}>"{dailyHadith.english}"</Text>
            <View style={styles.hadithFooter}>
              <Text style={styles.hadithSource}>{dailyHadith.source}</Text>
              <Text style={styles.hadithNarrator}>Narrated by {dailyHadith.narrator}</Text>
            </View>
          </View>
        )}

        {/* Dhikr Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Dhikr Counter</Text>
          <Text style={styles.sectionSubtitle}>Zikrmatik - Daily Remembrance</Text>
          
          <View style={styles.dhikrGrid}>
            {dhikrTypes.map(dhikr => (
              <TouchableOpacity
                key={dhikr.id}
                style={styles.dhikrItem}
                onPress={() => openDhikrCounter(dhikr)}
              >
                <Text style={styles.dhikrArabic}>{dhikr.arabic}</Text>
                <Text style={styles.dhikrTranslit}>{dhikr.transliteration}</Text>
                <Text style={styles.dhikrTarget}>Target: {dhikr.default_target}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Asma-ul Husna Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Asma-ul Husna</Text>
          <Text style={styles.sectionSubtitle}>99 Beautiful Names of Allah</Text>
          
          <View style={styles.asmaGrid}>
            {asmaNames.slice(0, 9).map(name => (
              <TouchableOpacity
                key={name.number}
                style={styles.asmaItem}
                onPress={() => openAsmaDetail(name)}
              >
                <Text style={styles.asmaNumber}>{name.number}</Text>
                <Text style={styles.asmaArabic}>{name.arabic}</Text>
                <Text style={styles.asmaTranslit}>{name.transliteration}</Text>
              </TouchableOpacity>
            ))}
          </View>
          
          <TouchableOpacity
            style={styles.viewAllButton}
            onPress={() => {
              setSelectedAsma(null);
              setShowAsmaModal(true);
            }}
          >
            <Text style={styles.viewAllText}>View All 99 Names</Text>
            <Ionicons name="arrow-forward" size={18} color={COLORS.secondary} />
          </TouchableOpacity>
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* Dhikr Counter Modal */}
      <Modal
        visible={showDhikrModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowDhikrModal(false)}
      >
        <View style={styles.dhikrModalOverlay}>
          <View style={styles.dhikrModalContent}>
            <TouchableOpacity
              style={styles.closeButton}
              onPress={() => setShowDhikrModal(false)}
            >
              <Ionicons name="close" size={24} color={COLORS.text} />
            </TouchableOpacity>
            
            {selectedDhikr && (
              <>
                <Text style={styles.dhikrModalArabic}>{selectedDhikr.arabic}</Text>
                <Text style={styles.dhikrModalTranslit}>{selectedDhikr.transliteration}</Text>
                <Text style={styles.dhikrModalMeaning}>{selectedDhikr.en}</Text>
                
                <View style={styles.counterContainer}>
                  <Text style={styles.counterNumber}>{dhikrCount}</Text>
                  <Text style={styles.counterTarget}>/ {dhikrTarget}</Text>
                </View>
                
                <View style={styles.progressBar}>
                  <View
                    style={[
                      styles.progressFill,
                      { width: `${Math.min((dhikrCount / dhikrTarget) * 100, 100)}%` }
                    ]}
                  />
                </View>
                
                {dhikrCount >= dhikrTarget && (
                  <View style={styles.completedBadge}>
                    <Ionicons name="checkmark-circle" size={20} color={COLORS.success} />
                    <Text style={styles.completedText}>Target Completed!</Text>
                  </View>
                )}
                
                <TouchableOpacity
                  style={styles.tapButton}
                  onPress={incrementDhikr}
                  activeOpacity={0.7}
                >
                  <Ionicons name="add" size={48} color={COLORS.text} />
                  <Text style={styles.tapText}>Tap to Count</Text>
                </TouchableOpacity>
                
                <TouchableOpacity
                  style={styles.resetButton}
                  onPress={resetDhikr}
                >
                  <Ionicons name="refresh" size={18} color={COLORS.textSecondary} />
                  <Text style={styles.resetText}>Reset Counter</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* Asma-ul Husna Modal */}
      <Modal
        visible={showAsmaModal}
        animationType="slide"
        onRequestClose={() => setShowAsmaModal(false)}
      >
        <SafeAreaView style={styles.asmaModalContainer}>
          <View style={styles.asmaModalHeader}>
            <TouchableOpacity onPress={() => setShowAsmaModal(false)}>
              <Ionicons name="arrow-back" size={24} color={COLORS.text} />
            </TouchableOpacity>
            <Text style={styles.asmaModalTitle}>
              {selectedAsma ? selectedAsma.transliteration : 'Asma-ul Husna'}
            </Text>
            <View style={{ width: 24 }} />
          </View>
          
          {selectedAsma ? (
            <ScrollView style={styles.asmaDetailScroll}>
              <View style={styles.asmaDetailCard}>
                <Text style={styles.asmaDetailNumber}>#{selectedAsma.number}</Text>
                <Text style={styles.asmaDetailArabic}>{selectedAsma.arabic}</Text>
                <Text style={styles.asmaDetailTranslit}>{selectedAsma.transliteration}</Text>
                
                <View style={styles.meaningSection}>
                  <Text style={styles.meaningLabel}>English</Text>
                  <Text style={styles.meaningName}>{selectedAsma.en}</Text>
                  <Text style={styles.meaningDesc}>{selectedAsma.meaning_en}</Text>
                </View>
                
                <View style={styles.meaningSection}>
                  <Text style={styles.meaningLabel}>Türkçe</Text>
                  <Text style={styles.meaningName}>{selectedAsma.tr}</Text>
                  <Text style={styles.meaningDesc}>{selectedAsma.meaning_tr}</Text>
                </View>
              </View>
            </ScrollView>
          ) : (
            <FlatList
              data={asmaNames}
              keyExtractor={(item) => item.number.toString()}
              numColumns={3}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={styles.asmaListItem}
                  onPress={() => setSelectedAsma(item)}
                >
                  <Text style={styles.asmaListNumber}>{item.number}</Text>
                  <Text style={styles.asmaListArabic}>{item.arabic}</Text>
                  <Text style={styles.asmaListTranslit}>{item.transliteration}</Text>
                </TouchableOpacity>
              )}
              contentContainerStyle={styles.asmaList}
            />
          )}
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
  hadithCard: {
    backgroundColor: COLORS.primary,
    marginHorizontal: 16,
    borderRadius: 16,
    padding: 20,
    marginBottom: 24,
  },
  hadithHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  hadithLabel: {
    color: COLORS.secondary,
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 8,
  },
  hadithArabic: {
    color: COLORS.arabic,
    fontSize: 20,
    textAlign: 'right',
    lineHeight: 34,
    marginBottom: 12,
  },
  hadithTranslation: {
    color: COLORS.text,
    fontSize: 14,
    lineHeight: 22,
    fontStyle: 'italic',
  },
  hadithFooter: {
    marginTop: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.secondary + '30',
  },
  hadithSource: {
    color: COLORS.secondary,
    fontSize: 12,
    fontWeight: '600',
  },
  hadithNarrator: {
    color: COLORS.textSecondary,
    fontSize: 11,
    marginTop: 4,
  },
  section: {
    marginBottom: 24,
    paddingHorizontal: 16,
  },
  sectionTitle: {
    color: COLORS.text,
    fontSize: 20,
    fontWeight: '700',
  },
  sectionSubtitle: {
    color: COLORS.textSecondary,
    fontSize: 13,
    marginTop: 4,
    marginBottom: 16,
  },
  dhikrGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -4,
  },
  dhikrItem: {
    width: '48%',
    backgroundColor: COLORS.card,
    borderRadius: 12,
    padding: 16,
    margin: '1%',
    alignItems: 'center',
  },
  dhikrArabic: {
    color: COLORS.arabic,
    fontSize: 20,
    textAlign: 'center',
  },
  dhikrTranslit: {
    color: COLORS.text,
    fontSize: 12,
    marginTop: 8,
    fontWeight: '600',
  },
  dhikrTarget: {
    color: COLORS.textSecondary,
    fontSize: 10,
    marginTop: 4,
  },
  asmaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -4,
  },
  asmaItem: {
    width: '31%',
    backgroundColor: COLORS.card,
    borderRadius: 12,
    padding: 12,
    margin: '1.16%',
    alignItems: 'center',
  },
  asmaNumber: {
    color: COLORS.secondary,
    fontSize: 10,
    fontWeight: '700',
  },
  asmaArabic: {
    color: COLORS.arabic,
    fontSize: 18,
    marginTop: 4,
  },
  asmaTranslit: {
    color: COLORS.textSecondary,
    fontSize: 9,
    marginTop: 4,
    textAlign: 'center',
  },
  viewAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.card,
    paddingVertical: 14,
    borderRadius: 12,
    marginTop: 12,
  },
  viewAllText: {
    color: COLORS.secondary,
    fontSize: 14,
    fontWeight: '600',
    marginRight: 8,
  },
  // Dhikr Modal
  dhikrModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  dhikrModalContent: {
    backgroundColor: COLORS.card,
    borderRadius: 24,
    padding: 24,
    width: '85%',
    alignItems: 'center',
  },
  closeButton: {
    position: 'absolute',
    top: 16,
    right: 16,
  },
  dhikrModalArabic: {
    color: COLORS.arabic,
    fontSize: 32,
    marginTop: 16,
    marginBottom: 8,
  },
  dhikrModalTranslit: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '600',
  },
  dhikrModalMeaning: {
    color: COLORS.textSecondary,
    fontSize: 14,
    marginTop: 8,
    textAlign: 'center',
  },
  counterContainer: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginTop: 32,
  },
  counterNumber: {
    color: COLORS.secondary,
    fontSize: 64,
    fontWeight: '700',
  },
  counterTarget: {
    color: COLORS.textSecondary,
    fontSize: 24,
    marginLeft: 8,
  },
  progressBar: {
    width: '100%',
    height: 8,
    backgroundColor: COLORS.background,
    borderRadius: 4,
    marginTop: 16,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: COLORS.secondary,
    borderRadius: 4,
  },
  completedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.success + '20',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    marginTop: 16,
  },
  completedText: {
    color: COLORS.success,
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 8,
  },
  tapButton: {
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: COLORS.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 24,
    borderWidth: 4,
    borderColor: COLORS.secondary,
  },
  tapText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 4,
  },
  resetButton: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 20,
  },
  resetText: {
    color: COLORS.textSecondary,
    fontSize: 14,
    marginLeft: 6,
  },
  // Asma Modal
  asmaModalContainer: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  asmaModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.card,
  },
  asmaModalTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '700',
  },
  asmaList: {
    padding: 8,
  },
  asmaListItem: {
    flex: 1,
    backgroundColor: COLORS.card,
    borderRadius: 12,
    padding: 12,
    margin: 4,
    alignItems: 'center',
    maxWidth: '31%',
  },
  asmaListNumber: {
    color: COLORS.secondary,
    fontSize: 10,
    fontWeight: '700',
  },
  asmaListArabic: {
    color: COLORS.arabic,
    fontSize: 16,
    marginTop: 4,
  },
  asmaListTranslit: {
    color: COLORS.textSecondary,
    fontSize: 8,
    marginTop: 4,
    textAlign: 'center',
  },
  asmaDetailScroll: {
    flex: 1,
  },
  asmaDetailCard: {
    backgroundColor: COLORS.card,
    margin: 16,
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
  },
  asmaDetailNumber: {
    color: COLORS.secondary,
    fontSize: 14,
    fontWeight: '700',
  },
  asmaDetailArabic: {
    color: COLORS.arabic,
    fontSize: 48,
    marginTop: 16,
  },
  asmaDetailTranslit: {
    color: COLORS.text,
    fontSize: 24,
    fontWeight: '600',
    marginTop: 8,
  },
  meaningSection: {
    width: '100%',
    marginTop: 24,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: COLORS.cardLight,
  },
  meaningLabel: {
    color: COLORS.secondary,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 8,
  },
  meaningName: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '600',
  },
  meaningDesc: {
    color: COLORS.textSecondary,
    fontSize: 14,
    lineHeight: 22,
    marginTop: 8,
  },
});
