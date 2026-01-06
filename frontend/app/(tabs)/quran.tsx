import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  FlatList,
  Modal,
  TextInput,
  RefreshControl,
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
  arabic: '#E8D5B7',
};

const API_BASE = process.env.EXPO_PUBLIC_BACKEND_URL || '';

interface Surah {
  number: number;
  name: string;
  englishName: string;
  englishNameTranslation: string;
  numberOfAyahs: number;
  revelationType: string;
}

interface Ayah {
  number: number;
  numberInSurah: number;
  arabic: string;
  english: string;
  turkish: string;
  juz: number;
  page: number;
}

interface DailyVerse {
  surah: number;
  ayah: number;
  surahName: string;
  surahNameArabic: string;
  arabic: string;
  english: string;
  turkish: string;
  juz: number;
  page: number;
  date: string;
}

export default function QuranScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [surahs, setSurahs] = useState<Surah[]>([]);
  const [dailyVerse, setDailyVerse] = useState<DailyVerse | null>(null);
  const [selectedSurah, setSelectedSurah] = useState<number | null>(null);
  const [surahAyahs, setSurahAyahs] = useState<Ayah[]>([]);
  const [loadingSurah, setLoadingSurah] = useState(false);
  const [viewMode, setViewMode] = useState<'surahs' | 'juz'>('surahs');
  const [selectedLanguage, setSelectedLanguage] = useState<'arabic' | 'english' | 'turkish'>('arabic');
  const [showSurahModal, setShowSurahModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      // Load daily verse
      const verseResponse = await axios.get(`${API_BASE}/api/quran/verse/daily`, { timeout: 15000 });
      setDailyVerse(verseResponse.data);

      // Load surahs list
      const surahsResponse = await axios.get(`${API_BASE}/api/quran/surahs`, { timeout: 15000 });
      setSurahs(surahsResponse.data.surahs);
    } catch (err) {
      console.error('Error loading Quran data:', err);
    } finally {
      setLoading(false);
    }
  };

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  }, []);

  const loadSurah = async (surahNumber: number) => {
    setLoadingSurah(true);
    setSelectedSurah(surahNumber);
    setShowSurahModal(true);
    
    try {
      const response = await axios.get(
        `${API_BASE}/api/quran/surah/${surahNumber}/translations`,
        { timeout: 30000 }
      );
      setSurahAyahs(response.data.ayahs || []);
    } catch (err) {
      console.error('Error loading surah:', err);
    } finally {
      setLoadingSurah(false);
    }
  };

  const filteredSurahs = surahs.filter(s => 
    s.englishName.toLowerCase().includes(searchQuery.toLowerCase()) ||
    s.englishNameTranslation.toLowerCase().includes(searchQuery.toLowerCase()) ||
    s.number.toString().includes(searchQuery)
  );

  const getCurrentSurah = () => {
    return surahs.find(s => s.number === selectedSurah);
  };

  const renderSurahItem = ({ item }: { item: Surah }) => (
    <TouchableOpacity
      style={styles.surahItem}
      onPress={() => loadSurah(item.number)}
    >
      <View style={styles.surahNumber}>
        <Text style={styles.surahNumberText}>{item.number}</Text>
      </View>
      <View style={styles.surahInfo}>
        <Text style={styles.surahName}>{item.englishName}</Text>
        <Text style={styles.surahTranslation}>{item.englishNameTranslation}</Text>
        <Text style={styles.surahMeta}>
          {item.revelationType} • {item.numberOfAyahs} Ayahs
        </Text>
      </View>
      <Text style={styles.surahArabic}>{item.name}</Text>
    </TouchableOpacity>
  );

  const renderAyahItem = ({ item }: { item: Ayah }) => (
    <View style={styles.ayahItem}>
      <View style={styles.ayahHeader}>
        <View style={styles.ayahBadge}>
          <Text style={styles.ayahBadgeText}>{item.numberInSurah}</Text>
        </View>
        <Text style={styles.ayahMeta}>Juz {item.juz} • Page {item.page}</Text>
      </View>
      <Text style={styles.ayahArabic}>{item.arabic}</Text>
      {selectedLanguage === 'english' && (
        <Text style={styles.ayahTranslation}>{item.english}</Text>
      )}
      {selectedLanguage === 'turkish' && (
        <Text style={styles.ayahTranslation}>{item.turkish}</Text>
      )}
    </View>
  );

  if (loading) {
    return (
      <View style={[styles.container, styles.centered]}>
        <ActivityIndicator size="large" color={COLORS.secondary} />
        <Text style={styles.loadingText}>Loading Quran...</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.title}>Al-Quran</Text>
        <Text style={styles.subtitle}>The Noble Quran</Text>
      </View>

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
        {/* Daily Verse Card */}
        {dailyVerse && (
          <View style={styles.dailyVerseCard}>
            <View style={styles.dailyVerseHeader}>
              <Ionicons name="sparkles" size={20} color={COLORS.secondary} />
              <Text style={styles.dailyVerseLabel}>Verse of the Day</Text>
            </View>
            <Text style={styles.dailyVerseArabic}>{dailyVerse.arabic}</Text>
            <Text style={styles.dailyVerseTranslation}>{dailyVerse.english}</Text>
            <Text style={styles.dailyVerseRef}>
              — {dailyVerse.surahName} ({dailyVerse.surah}:{dailyVerse.ayah})
            </Text>
          </View>
        )}

        {/* Search Bar */}
        <View style={styles.searchContainer}>
          <Ionicons name="search" size={20} color={COLORS.textSecondary} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search Surah..."
            placeholderTextColor={COLORS.textSecondary}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
        </View>

        {/* View Mode Toggle */}
        <View style={styles.viewToggle}>
          <TouchableOpacity
            style={[styles.toggleButton, viewMode === 'surahs' && styles.toggleButtonActive]}
            onPress={() => setViewMode('surahs')}
          >
            <Text style={[styles.toggleText, viewMode === 'surahs' && styles.toggleTextActive]}>
              Surahs
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.toggleButton, viewMode === 'juz' && styles.toggleButtonActive]}
            onPress={() => setViewMode('juz')}
          >
            <Text style={[styles.toggleText, viewMode === 'juz' && styles.toggleTextActive]}>
              Juz (30)
            </Text>
          </TouchableOpacity>
        </View>

        {/* Surahs List */}
        {viewMode === 'surahs' && (
          <View style={styles.surahsList}>
            {filteredSurahs.map(surah => (
              <TouchableOpacity
                key={surah.number}
                style={styles.surahItem}
                onPress={() => loadSurah(surah.number)}
              >
                <View style={styles.surahNumber}>
                  <Text style={styles.surahNumberText}>{surah.number}</Text>
                </View>
                <View style={styles.surahInfo}>
                  <Text style={styles.surahName}>{surah.englishName}</Text>
                  <Text style={styles.surahTranslation}>{surah.englishNameTranslation}</Text>
                  <Text style={styles.surahMeta}>
                    {surah.revelationType} • {surah.numberOfAyahs} Ayahs
                  </Text>
                </View>
                <Text style={styles.surahArabic}>{surah.name}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {/* Juz List */}
        {viewMode === 'juz' && (
          <View style={styles.juzGrid}>
            {[...Array(30)].map((_, i) => (
              <TouchableOpacity
                key={i + 1}
                style={styles.juzItem}
                onPress={() => {
                  // TODO: Navigate to Juz view
                }}
              >
                <Text style={styles.juzNumber}>Juz {i + 1}</Text>
                <Text style={styles.juzArabic}>الجزء {i + 1}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>

      {/* Surah Modal */}
      <Modal
        visible={showSurahModal}
        animationType="slide"
        onRequestClose={() => setShowSurahModal(false)}
      >
        <SafeAreaView style={styles.modalContainer}>
          {/* Modal Header */}
          <View style={styles.modalHeader}>
            <TouchableOpacity onPress={() => setShowSurahModal(false)}>
              <Ionicons name="arrow-back" size={24} color={COLORS.text} />
            </TouchableOpacity>
            <View style={styles.modalTitleContainer}>
              <Text style={styles.modalTitle}>
                {getCurrentSurah()?.englishName || 'Loading...'}
              </Text>
              <Text style={styles.modalSubtitle}>
                {getCurrentSurah()?.name}
              </Text>
            </View>
            <View style={styles.languageToggle}>
              <TouchableOpacity
                style={[
                  styles.langButton,
                  selectedLanguage === 'arabic' && styles.langButtonActive
                ]}
                onPress={() => setSelectedLanguage('arabic')}
              >
                <Text style={styles.langButtonText}>ع</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.langButton,
                  selectedLanguage === 'english' && styles.langButtonActive
                ]}
                onPress={() => setSelectedLanguage('english')}
              >
                <Text style={styles.langButtonText}>EN</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.langButton,
                  selectedLanguage === 'turkish' && styles.langButtonActive
                ]}
                onPress={() => setSelectedLanguage('turkish')}
              >
                <Text style={styles.langButtonText}>TR</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Ayahs List */}
          {loadingSurah ? (
            <View style={styles.centered}>
              <ActivityIndicator size="large" color={COLORS.secondary} />
            </View>
          ) : (
            <FlatList
              data={surahAyahs}
              keyExtractor={(item) => item.number.toString()}
              renderItem={renderAyahItem}
              contentContainerStyle={styles.ayahsList}
              showsVerticalScrollIndicator={false}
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
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    color: COLORS.text,
    marginTop: 16,
    fontSize: 16,
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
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
  scrollView: {
    flex: 1,
  },
  dailyVerseCard: {
    backgroundColor: COLORS.primary,
    marginHorizontal: 16,
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
  },
  dailyVerseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  dailyVerseLabel: {
    color: COLORS.secondary,
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 8,
  },
  dailyVerseArabic: {
    color: COLORS.arabic,
    fontSize: 22,
    textAlign: 'right',
    lineHeight: 38,
    marginBottom: 12,
    fontFamily: 'System',
  },
  dailyVerseTranslation: {
    color: COLORS.text,
    fontSize: 14,
    lineHeight: 22,
    fontStyle: 'italic',
  },
  dailyVerseRef: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 12,
    textAlign: 'right',
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.card,
    marginHorizontal: 16,
    paddingHorizontal: 12,
    borderRadius: 12,
    marginBottom: 16,
  },
  searchInput: {
    flex: 1,
    color: COLORS.text,
    fontSize: 16,
    paddingVertical: 12,
    marginLeft: 8,
  },
  viewToggle: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginBottom: 16,
    backgroundColor: COLORS.card,
    borderRadius: 12,
    padding: 4,
  },
  toggleButton: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 8,
  },
  toggleButtonActive: {
    backgroundColor: COLORS.primary,
  },
  toggleText: {
    color: COLORS.textSecondary,
    fontSize: 14,
    fontWeight: '600',
  },
  toggleTextActive: {
    color: COLORS.secondary,
  },
  surahsList: {
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
  surahItem: {
    backgroundColor: COLORS.card,
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
  },
  surahNumber: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  surahNumberText: {
    color: COLORS.secondary,
    fontSize: 14,
    fontWeight: '700',
  },
  surahInfo: {
    flex: 1,
    marginLeft: 12,
  },
  surahName: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '600',
  },
  surahTranslation: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  surahMeta: {
    color: COLORS.secondary,
    fontSize: 11,
    marginTop: 4,
  },
  surahArabic: {
    color: COLORS.arabic,
    fontSize: 18,
  },
  juzGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 12,
    paddingBottom: 24,
  },
  juzItem: {
    width: '30%',
    backgroundColor: COLORS.card,
    borderRadius: 12,
    padding: 16,
    margin: '1.66%',
    alignItems: 'center',
  },
  juzNumber: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '600',
  },
  juzArabic: {
    color: COLORS.secondary,
    fontSize: 12,
    marginTop: 4,
  },
  modalContainer: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.card,
  },
  modalTitleContainer: {
    flex: 1,
    marginLeft: 16,
  },
  modalTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '700',
  },
  modalSubtitle: {
    color: COLORS.secondary,
    fontSize: 14,
  },
  languageToggle: {
    flexDirection: 'row',
  },
  langButton: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    marginLeft: 4,
  },
  langButtonActive: {
    backgroundColor: COLORS.primary,
  },
  langButtonText: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '600',
  },
  ayahsList: {
    padding: 16,
  },
  ayahItem: {
    backgroundColor: COLORS.card,
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
  },
  ayahHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  ayahBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  ayahBadgeText: {
    color: COLORS.secondary,
    fontSize: 12,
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
    fontFamily: 'System',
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
});
