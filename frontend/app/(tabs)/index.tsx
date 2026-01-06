import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Platform,
  Alert,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';
import { format, differenceInSeconds, parse, addDays } from 'date-fns';

const COLORS = {
  primary: '#1B4D3E',
  secondary: '#C9A227',
  background: '#0D1B2A',
  card: '#1B2838',
  cardLight: '#243447',
  text: '#FFFFFF',
  textSecondary: '#A0AEC0',
  accent: '#2E8B57',
  fajr: '#4A90A4',
  sunrise: '#F5A623',
  dhuhr: '#7ED321',
  asr: '#BD10E0',
  maghrib: '#F8E71C',
  isha: '#50E3C2',
};

const API_BASE = process.env.EXPO_PUBLIC_BACKEND_URL || '';

interface PrayerTime {
  name: string;
  time: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  arabicName: string;
}

interface PrayerData {
  fajr: string;
  sunrise: string;
  dhuhr: string;
  asr: string;
  maghrib: string;
  isha: string;
  date: string;
  hijri_date: string;
  method_name: string;
  timezone: string;
}

export default function PrayerTimesScreen() {
  const insets = useSafeAreaInsets();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [prayerData, setPrayerData] = useState<PrayerData | null>(null);
  const [location, setLocation] = useState<{ lat: number; lon: number } | null>(null);
  const [locationName, setLocationName] = useState<string>('Loading...');
  const [nextPrayer, setNextPrayer] = useState<{ name: string; time: string; countdown: string } | null>(null);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [error, setError] = useState<string | null>(null);

  // Update current time every second
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Calculate next prayer and countdown
  useEffect(() => {
    if (!prayerData) return;

    const prayers: { name: string; time: string }[] = [
      { name: 'Fajr', time: prayerData.fajr },
      { name: 'Sunrise', time: prayerData.sunrise },
      { name: 'Dhuhr', time: prayerData.dhuhr },
      { name: 'Asr', time: prayerData.asr },
      { name: 'Maghrib', time: prayerData.maghrib },
      { name: 'Isha', time: prayerData.isha },
    ];

    const now = currentTime;
    const today = format(now, 'yyyy-MM-dd');

    let found = false;
    for (const prayer of prayers) {
      const prayerTime = parse(`${today} ${prayer.time}`, 'yyyy-MM-dd HH:mm', new Date());
      if (prayerTime > now) {
        const diffSeconds = differenceInSeconds(prayerTime, now);
        const hours = Math.floor(diffSeconds / 3600);
        const minutes = Math.floor((diffSeconds % 3600) / 60);
        const seconds = diffSeconds % 60;
        setNextPrayer({
          name: prayer.name,
          time: prayer.time,
          countdown: `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`,
        });
        found = true;
        break;
      }
    }

    if (!found) {
      // Next prayer is Fajr tomorrow
      const tomorrow = format(addDays(now, 1), 'yyyy-MM-dd');
      const fajrTomorrow = parse(`${tomorrow} ${prayerData.fajr}`, 'yyyy-MM-dd HH:mm', new Date());
      const diffSeconds = differenceInSeconds(fajrTomorrow, now);
      const hours = Math.floor(diffSeconds / 3600);
      const minutes = Math.floor((diffSeconds % 3600) / 60);
      const seconds = diffSeconds % 60;
      setNextPrayer({
        name: 'Fajr',
        time: prayerData.fajr,
        countdown: `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`,
      });
    }
  }, [prayerData, currentTime]);

  const fetchPrayerTimes = useCallback(async (lat: number, lon: number) => {
    try {
      // Get saved calculation method
      const savedMethod = await AsyncStorage.getItem('calculationMethod');
      const method = savedMethod ? parseInt(savedMethod) : 2;

      const response = await axios.get(`${API_BASE}/api/prayer-times`, {
        params: { latitude: lat, longitude: lon, method },
        timeout: 15000,
      });

      setPrayerData(response.data);
      setError(null);

      // Cache for offline use
      await AsyncStorage.setItem('cachedPrayerData', JSON.stringify(response.data));
      await AsyncStorage.setItem('cachedPrayerDate', format(new Date(), 'yyyy-MM-dd'));
    } catch (err: any) {
      console.error('Error fetching prayer times:', err);
      
      // Try to load from cache
      const cachedData = await AsyncStorage.getItem('cachedPrayerData');
      const cachedDate = await AsyncStorage.getItem('cachedPrayerDate');
      
      if (cachedData && cachedDate === format(new Date(), 'yyyy-MM-dd')) {
        setPrayerData(JSON.parse(cachedData));
        setError('Using cached data (offline)');
      } else {
        setError('Unable to fetch prayer times. Please check your connection.');
      }
    }
  }, []);

  const getLocationName = async (lat: number, lon: number) => {
    try {
      const [result] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lon });
      if (result) {
        const name = result.city || result.district || result.subregion || 'Unknown';
        const country = result.country || '';
        setLocationName(`${name}, ${country}`);
        await AsyncStorage.setItem('locationName', `${name}, ${country}`);
      }
    } catch (err) {
      console.error('Error getting location name:', err);
      const cached = await AsyncStorage.getItem('locationName');
      if (cached) setLocationName(cached);
    }
  };

  const loadLocation = useCallback(async () => {
    try {
      console.log('Loading location...');
      // Check for saved location first
      const savedLat = await AsyncStorage.getItem('savedLatitude');
      const savedLon = await AsyncStorage.getItem('savedLongitude');
      const savedLocationName = await AsyncStorage.getItem('locationName');
      
      console.log('Saved location:', savedLat, savedLon, savedLocationName);
      
      if (savedLat && savedLon) {
        const lat = parseFloat(savedLat);
        const lon = parseFloat(savedLon);
        setLocation({ lat, lon });
        if (savedLocationName) {
          setLocationName(savedLocationName);
        }
        await fetchPrayerTimes(lat, lon);
        setLoading(false);
        return;
      }

      // Request location permission only if no saved location
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') {
          setError('Location permission denied. Please enable location or select a city manually.');
          setLoading(false);
          return;
        }

        // Get current location
        const loc = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });

        const { latitude, longitude } = loc.coords;
        setLocation({ lat: latitude, lon: longitude });
        
        // Save location
        await AsyncStorage.setItem('savedLatitude', latitude.toString());
        await AsyncStorage.setItem('savedLongitude', longitude.toString());
        
        await getLocationName(latitude, longitude);
        await fetchPrayerTimes(latitude, longitude);
      } catch (locErr) {
        console.error('Location error:', locErr);
        setError('Location permission denied. Please select a city manually from settings.');
      }
    } catch (err: any) {
      console.error('Error loading location:', err);
      setError('Unable to get location. Please select a city manually from settings.');
    } finally {
      setLoading(false);
    }
  }, [fetchPrayerTimes]);

  useEffect(() => {
    loadLocation();
  }, [loadLocation]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    if (location) {
      await fetchPrayerTimes(location.lat, location.lon);
    } else {
      await loadLocation();
    }
    setRefreshing(false);
  }, [location, fetchPrayerTimes, loadLocation]);

  const getPrayerTimes = (): PrayerTime[] => {
    if (!prayerData) return [];
    return [
      { name: 'Fajr', time: prayerData.fajr, icon: 'moon-outline', color: COLORS.fajr, arabicName: 'الفجر' },
      { name: 'Sunrise', time: prayerData.sunrise, icon: 'sunny-outline', color: COLORS.sunrise, arabicName: 'الشروق' },
      { name: 'Dhuhr', time: prayerData.dhuhr, icon: 'sunny', color: COLORS.dhuhr, arabicName: 'الظهر' },
      { name: 'Asr', time: prayerData.asr, icon: 'partly-sunny-outline', color: COLORS.asr, arabicName: 'العصر' },
      { name: 'Maghrib', time: prayerData.maghrib, icon: 'cloudy-night-outline', color: COLORS.maghrib, arabicName: 'المغرب' },
      { name: 'Isha', time: prayerData.isha, icon: 'moon', color: COLORS.isha, arabicName: 'العشاء' },
    ];
  };

  const isCurrentPrayer = (prayerName: string): boolean => {
    return nextPrayer?.name === prayerName;
  };

  if (loading) {
    return (
      <View style={[styles.container, styles.centered]}>
        <ActivityIndicator size="large" color={COLORS.secondary} />
        <Text style={styles.loadingText}>Loading prayer times...</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={COLORS.secondary}
            colors={[COLORS.secondary]}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerTop}>
            <View style={styles.locationContainer}>
              <Ionicons name="location" size={18} color={COLORS.secondary} />
              <Text style={styles.locationText}>{locationName}</Text>
            </View>
            <Text style={styles.currentTime}>{format(currentTime, 'HH:mm:ss')}</Text>
          </View>
          
          {prayerData && (
            <View style={styles.dateContainer}>
              <Text style={styles.gregorianDate}>{prayerData.date}</Text>
              <Text style={styles.hijriDate}>{prayerData.hijri_date}</Text>
            </View>
          )}
        </View>

        {/* Next Prayer Card */}
        {nextPrayer && (
          <View style={styles.nextPrayerCard}>
            <View style={styles.nextPrayerHeader}>
              <Text style={styles.nextPrayerLabel}>Next Prayer</Text>
              <View style={styles.methodBadge}>
                <Text style={styles.methodText}>
                  {prayerData?.method_name?.split(',')[0] || 'ISNA'}
                </Text>
              </View>
            </View>
            <View style={styles.nextPrayerContent}>
              <View>
                <Text style={styles.nextPrayerName}>{nextPrayer.name}</Text>
                <Text style={styles.nextPrayerTime}>{nextPrayer.time}</Text>
              </View>
              <View style={styles.countdownContainer}>
                <Text style={styles.countdownLabel}>Time Remaining</Text>
                <Text style={styles.countdown}>{nextPrayer.countdown}</Text>
              </View>
            </View>
          </View>
        )}

        {/* Error Message */}
        {error && (
          <View style={styles.errorContainer}>
            <Ionicons name="warning-outline" size={20} color="#FFA500" />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        {/* Prayer Times List */}
        <View style={styles.prayerListContainer}>
          <Text style={styles.sectionTitle}>Today's Prayer Times</Text>
          {getPrayerTimes().map((prayer, index) => (
            <TouchableOpacity
              key={prayer.name}
              style={[
                styles.prayerCard,
                isCurrentPrayer(prayer.name) && styles.activePrayerCard,
              ]}
              activeOpacity={0.7}
            >
              <View style={styles.prayerLeft}>
                <View style={[styles.prayerIcon, { backgroundColor: prayer.color + '20' }]}>
                  <Ionicons name={prayer.icon} size={24} color={prayer.color} />
                </View>
                <View style={styles.prayerInfo}>
                  <Text style={styles.prayerName}>{prayer.name}</Text>
                  <Text style={styles.prayerArabic}>{prayer.arabicName}</Text>
                </View>
              </View>
              <View style={styles.prayerRight}>
                <Text style={[
                  styles.prayerTime,
                  isCurrentPrayer(prayer.name) && styles.activePrayerTime
                ]}>
                  {prayer.time}
                </Text>
                {isCurrentPrayer(prayer.name) && (
                  <View style={styles.nextBadge}>
                    <Text style={styles.nextBadgeText}>NEXT</Text>
                  </View>
                )}
              </View>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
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
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
  header: {
    marginTop: 8,
    marginBottom: 16,
  },
  headerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  locationContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  locationText: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 6,
  },
  currentTime: {
    color: COLORS.secondary,
    fontSize: 18,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  dateContainer: {
    marginTop: 8,
  },
  gregorianDate: {
    color: COLORS.textSecondary,
    fontSize: 14,
  },
  hijriDate: {
    color: COLORS.secondary,
    fontSize: 16,
    fontWeight: '600',
    marginTop: 2,
  },
  nextPrayerCard: {
    backgroundColor: COLORS.primary,
    borderRadius: 16,
    padding: 20,
    marginBottom: 20,
  },
  nextPrayerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  nextPrayerLabel: {
    color: COLORS.textSecondary,
    fontSize: 14,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  methodBadge: {
    backgroundColor: COLORS.secondary + '30',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  methodText: {
    color: COLORS.secondary,
    fontSize: 11,
    fontWeight: '600',
  },
  nextPrayerContent: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  nextPrayerName: {
    color: COLORS.text,
    fontSize: 32,
    fontWeight: '700',
  },
  nextPrayerTime: {
    color: COLORS.secondary,
    fontSize: 20,
    fontWeight: '600',
    marginTop: 4,
  },
  countdownContainer: {
    alignItems: 'flex-end',
  },
  countdownLabel: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginBottom: 4,
  },
  countdown: {
    color: COLORS.text,
    fontSize: 28,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  errorContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFA50020',
    padding: 12,
    borderRadius: 8,
    marginBottom: 16,
  },
  errorText: {
    color: '#FFA500',
    fontSize: 14,
    marginLeft: 8,
    flex: 1,
  },
  prayerListContainer: {
    marginTop: 8,
  },
  sectionTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 12,
  },
  prayerCard: {
    backgroundColor: COLORS.card,
    borderRadius: 12,
    padding: 16,
    marginBottom: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  activePrayerCard: {
    backgroundColor: COLORS.cardLight,
    borderWidth: 1,
    borderColor: COLORS.secondary,
  },
  prayerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  prayerIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  prayerInfo: {
    marginLeft: 12,
  },
  prayerName: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '600',
  },
  prayerArabic: {
    color: COLORS.textSecondary,
    fontSize: 14,
    marginTop: 2,
  },
  prayerRight: {
    alignItems: 'flex-end',
  },
  prayerTime: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '700',
  },
  activePrayerTime: {
    color: COLORS.secondary,
  },
  nextBadge: {
    backgroundColor: COLORS.secondary,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    marginTop: 4,
  },
  nextBadgeText: {
    color: COLORS.background,
    fontSize: 10,
    fontWeight: '700',
  },
});
