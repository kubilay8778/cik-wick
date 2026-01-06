import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Switch,
  Alert,
  ActivityIndicator,
  Platform,
  Modal,
  FlatList,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import axios from 'axios';
import Constants from 'expo-constants';

const COLORS = {
  primary: '#1B4D3E',
  secondary: '#C9A227',
  background: '#0D1B2A',
  card: '#1B2838',
  cardLight: '#243447',
  text: '#FFFFFF',
  textSecondary: '#A0AEC0',
  accent: '#2E8B57',
  danger: '#E53935',
};

const API_BASE = Constants.expoConfig?.extra?.apiUrl || '';

const CALCULATION_METHODS = [
  { id: 0, name: 'Shia Ithna-Ashari (Jafari)', short: 'Jafari' },
  { id: 1, name: 'University of Islamic Sciences, Karachi', short: 'Karachi' },
  { id: 2, name: 'Islamic Society of North America (ISNA)', short: 'ISNA' },
  { id: 3, name: 'Muslim World League (MWL)', short: 'MWL' },
  { id: 4, name: 'Umm Al-Qura University, Makkah', short: 'Makkah' },
  { id: 5, name: 'Egyptian General Authority of Survey', short: 'Egypt' },
  { id: 7, name: 'Institute of Geophysics, Tehran', short: 'Tehran' },
  { id: 8, name: 'Gulf Region', short: 'Gulf' },
  { id: 9, name: 'Kuwait', short: 'Kuwait' },
  { id: 10, name: 'Qatar', short: 'Qatar' },
  { id: 11, name: 'Majlis Ugama Islam Singapura', short: 'Singapore' },
  { id: 12, name: 'Union Organization Islamic de France', short: 'France' },
  { id: 13, name: 'Diyanet İşleri Başkanlığı, Turkey', short: 'Diyanet' },
  { id: 14, name: 'Spiritual Administration of Muslims of Russia', short: 'Russia' },
  { id: 15, name: 'Moonsighting Committee Worldwide', short: 'Moonsighting' },
];

interface City {
  name: string;
  country: string;
  admin1?: string;
  latitude: number;
  longitude: number;
  timezone: string;
}

export default function SettingsScreen() {
  const [loading, setLoading] = useState(false);
  const [calculationMethod, setCalculationMethod] = useState(2);
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [notificationMinutes, setNotificationMinutes] = useState(5);
  const [locationName, setLocationName] = useState<string>('');
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  
  // City Search Modal
  const [showCityModal, setShowCityModal] = useState(false);
  const [citySearch, setCitySearch] = useState('');
  const [cityResults, setCityResults] = useState<City[]>([]);
  const [searchingCities, setSearchingCities] = useState(false);
  
  // Calculation Method Modal
  const [showMethodModal, setShowMethodModal] = useState(false);

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    try {
      const savedMethod = await AsyncStorage.getItem('calculationMethod');
      if (savedMethod) setCalculationMethod(parseInt(savedMethod));

      const savedNotifications = await AsyncStorage.getItem('notificationsEnabled');
      if (savedNotifications !== null) setNotificationsEnabled(savedNotifications === 'true');

      const savedMinutes = await AsyncStorage.getItem('notificationMinutes');
      if (savedMinutes) setNotificationMinutes(parseInt(savedMinutes));

      const savedLocation = await AsyncStorage.getItem('locationName');
      if (savedLocation) setLocationName(savedLocation);

      const savedLat = await AsyncStorage.getItem('savedLatitude');
      const savedLon = await AsyncStorage.getItem('savedLongitude');
      if (savedLat) setLatitude(parseFloat(savedLat));
      if (savedLon) setLongitude(parseFloat(savedLon));
    } catch (err) {
      console.error('Error loading settings:', err);
    }
  };

  const saveCalculationMethod = async (methodId: number) => {
    setCalculationMethod(methodId);
    await AsyncStorage.setItem('calculationMethod', methodId.toString());
    setShowMethodModal(false);
    Alert.alert('Success', 'Calculation method updated. Pull to refresh prayer times.');
  };

  const toggleNotifications = async (value: boolean) => {
    setNotificationsEnabled(value);
    await AsyncStorage.setItem('notificationsEnabled', value.toString());

    if (value) {
      // Request notification permissions
      const { status } = await Notifications.requestPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission Required', 'Please enable notifications in your device settings.');
        setNotificationsEnabled(false);
        await AsyncStorage.setItem('notificationsEnabled', 'false');
      }
    }
  };

  const useCurrentLocation = async () => {
    setLoading(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission Denied', 'Location permission is required.');
        return;
      }

      const loc = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      const { latitude: lat, longitude: lon } = loc.coords;
      setLatitude(lat);
      setLongitude(lon);
      await AsyncStorage.setItem('savedLatitude', lat.toString());
      await AsyncStorage.setItem('savedLongitude', lon.toString());

      // Get location name
      const [result] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lon });
      if (result) {
        const name = `${result.city || result.district || 'Unknown'}, ${result.country || ''}`;
        setLocationName(name);
        await AsyncStorage.setItem('locationName', name);
      }

      Alert.alert('Success', 'Location updated successfully.');
    } catch (err) {
      console.error('Error getting location:', err);
      Alert.alert('Error', 'Unable to get current location.');
    } finally {
      setLoading(false);
    }
  };

  const searchCities = async (query: string) => {
    setCitySearch(query);
    if (query.length < 2) {
      setCityResults([]);
      return;
    }

    setSearchingCities(true);
    try {
      const response = await axios.get(`${API_BASE}/api/cities/search`, {
        params: { q: query },
        timeout: 10000,
      });
      setCityResults(response.data.results || []);
    } catch (err) {
      console.error('Error searching cities:', err);
    } finally {
      setSearchingCities(false);
    }
  };

  const selectCity = async (city: City) => {
    setLatitude(city.latitude);
    setLongitude(city.longitude);
    const name = `${city.name}, ${city.country}`;
    setLocationName(name);

    await AsyncStorage.setItem('savedLatitude', city.latitude.toString());
    await AsyncStorage.setItem('savedLongitude', city.longitude.toString());
    await AsyncStorage.setItem('locationName', name);

    setShowCityModal(false);
    setCitySearch('');
    setCityResults([]);

    Alert.alert('Success', `Location set to ${city.name}. Pull to refresh prayer times.`);
  };

  const clearCache = async () => {
    Alert.alert(
      'Clear Cache',
      'This will clear cached prayer times. Are you sure?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear',
          style: 'destructive',
          onPress: async () => {
            await AsyncStorage.removeItem('cachedPrayerData');
            await AsyncStorage.removeItem('cachedPrayerDate');
            await AsyncStorage.removeItem('cachedQiblaDirection');
            Alert.alert('Success', 'Cache cleared successfully.');
          },
        },
      ]
    );
  };

  const getMethodName = (id: number): string => {
    return CALCULATION_METHODS.find(m => m.id === id)?.short || 'Unknown';
  };

  const getFullMethodName = (id: number): string => {
    return CALCULATION_METHODS.find(m => m.id === id)?.name || 'Unknown';
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.title}>Settings</Text>
          <Text style={styles.subtitle}>Configure your prayer times</Text>
        </View>

        {/* Location Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Location</Text>
          
          <View style={styles.card}>
            <View style={styles.cardRow}>
              <View style={styles.cardLeft}>
                <Ionicons name="location" size={22} color={COLORS.secondary} />
                <View style={styles.cardInfo}>
                  <Text style={styles.cardLabel}>Current Location</Text>
                  <Text style={styles.cardValue}>{locationName || 'Not set'}</Text>
                  {latitude && longitude && (
                    <Text style={styles.cardSubvalue}>
                      {latitude.toFixed(4)}°, {longitude.toFixed(4)}°
                    </Text>
                  )}
                </View>
              </View>
            </View>
          </View>

          <TouchableOpacity
            style={styles.button}
            onPress={useCurrentLocation}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator size="small" color={COLORS.text} />
            ) : (
              <>
                <Ionicons name="navigate" size={18} color={COLORS.text} />
                <Text style={styles.buttonText}>Use Current Location</Text>
              </>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.button, styles.buttonOutline]}
            onPress={() => setShowCityModal(true)}
          >
            <Ionicons name="search" size={18} color={COLORS.secondary} />
            <Text style={[styles.buttonText, styles.buttonTextOutline]}>Search City</Text>
          </TouchableOpacity>
        </View>

        {/* Calculation Method Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Prayer Calculation</Text>
          
          <TouchableOpacity
            style={styles.card}
            onPress={() => setShowMethodModal(true)}
          >
            <View style={styles.cardRow}>
              <View style={styles.cardLeft}>
                <Ionicons name="calculator" size={22} color={COLORS.secondary} />
                <View style={styles.cardInfo}>
                  <Text style={styles.cardLabel}>Calculation Method</Text>
                  <Text style={styles.cardValue}>{getMethodName(calculationMethod)}</Text>
                  <Text style={styles.cardSubvalue} numberOfLines={2}>
                    {getFullMethodName(calculationMethod)}
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={20} color={COLORS.textSecondary} />
            </View>
          </TouchableOpacity>
        </View>

        {/* Notifications Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Notifications</Text>
          
          <View style={styles.card}>
            <View style={styles.cardRow}>
              <View style={styles.cardLeft}>
                <Ionicons name="notifications" size={22} color={COLORS.secondary} />
                <View style={styles.cardInfo}>
                  <Text style={styles.cardLabel}>Adhan Notifications</Text>
                  <Text style={styles.cardSubvalue}>Get notified before prayer times</Text>
                </View>
              </View>
              <Switch
                value={notificationsEnabled}
                onValueChange={toggleNotifications}
                trackColor={{ false: COLORS.cardLight, true: COLORS.primary }}
                thumbColor={notificationsEnabled ? COLORS.secondary : COLORS.textSecondary}
              />
            </View>
          </View>

          {notificationsEnabled && (
            <View style={styles.card}>
              <View style={styles.cardRow}>
                <View style={styles.cardLeft}>
                  <Ionicons name="time" size={22} color={COLORS.secondary} />
                  <View style={styles.cardInfo}>
                    <Text style={styles.cardLabel}>Notify Before</Text>
                    <Text style={styles.cardSubvalue}>Minutes before prayer time</Text>
                  </View>
                </View>
                <View style={styles.minutesContainer}>
                  <TouchableOpacity
                    style={styles.minuteButton}
                    onPress={() => {
                      const newValue = Math.max(0, notificationMinutes - 5);
                      setNotificationMinutes(newValue);
                      AsyncStorage.setItem('notificationMinutes', newValue.toString());
                    }}
                  >
                    <Ionicons name="remove" size={18} color={COLORS.text} />
                  </TouchableOpacity>
                  <Text style={styles.minutesValue}>{notificationMinutes}</Text>
                  <TouchableOpacity
                    style={styles.minuteButton}
                    onPress={() => {
                      const newValue = Math.min(60, notificationMinutes + 5);
                      setNotificationMinutes(newValue);
                      AsyncStorage.setItem('notificationMinutes', newValue.toString());
                    }}
                  >
                    <Ionicons name="add" size={18} color={COLORS.text} />
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          )}
        </View>

        {/* Data Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Data</Text>
          
          <TouchableOpacity style={styles.card} onPress={clearCache}>
            <View style={styles.cardRow}>
              <View style={styles.cardLeft}>
                <Ionicons name="trash-outline" size={22} color={COLORS.danger} />
                <View style={styles.cardInfo}>
                  <Text style={[styles.cardLabel, { color: COLORS.danger }]}>Clear Cache</Text>
                  <Text style={styles.cardSubvalue}>Remove cached prayer times</Text>
                </View>
              </View>
            </View>
          </TouchableOpacity>
        </View>

        {/* About Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>About</Text>
          
          <View style={styles.card}>
            <View style={styles.cardRow}>
              <View style={styles.cardLeft}>
                <Ionicons name="information-circle" size={22} color={COLORS.secondary} />
                <View style={styles.cardInfo}>
                  <Text style={styles.cardLabel}>Islamic Prayer Times</Text>
                  <Text style={styles.cardSubvalue}>Version 1.0.0</Text>
                </View>
              </View>
            </View>
          </View>
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* City Search Modal */}
      <Modal
        visible={showCityModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowCityModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Search City</Text>
              <TouchableOpacity onPress={() => setShowCityModal(false)}>
                <Ionicons name="close" size={24} color={COLORS.text} />
              </TouchableOpacity>
            </View>
            
            <View style={styles.searchContainer}>
              <Ionicons name="search" size={20} color={COLORS.textSecondary} />
              <TextInput
                style={styles.searchInput}
                placeholder="Type city name..."
                placeholderTextColor={COLORS.textSecondary}
                value={citySearch}
                onChangeText={searchCities}
                autoFocus
              />
            </View>

            {searchingCities ? (
              <ActivityIndicator size="small" color={COLORS.secondary} style={{ marginTop: 20 }} />
            ) : (
              <FlatList
                data={cityResults}
                keyExtractor={(item, index) => `${item.name}-${item.latitude}-${index}`}
                renderItem={({ item }) => (
                  <TouchableOpacity
                    style={styles.cityItem}
                    onPress={() => selectCity(item)}
                  >
                    <Ionicons name="location-outline" size={20} color={COLORS.secondary} />
                    <View style={styles.cityInfo}>
                      <Text style={styles.cityName}>{item.name}</Text>
                      <Text style={styles.cityCountry}>
                        {item.admin1 ? `${item.admin1}, ` : ''}{item.country}
                      </Text>
                    </View>
                  </TouchableOpacity>
                )}
                ListEmptyComponent={
                  citySearch.length >= 2 ? (
                    <Text style={styles.emptyText}>No cities found</Text>
                  ) : (
                    <Text style={styles.emptyText}>Type at least 2 characters to search</Text>
                  )
                }
                style={styles.cityList}
              />
            )}
          </View>
        </View>
      </Modal>

      {/* Calculation Method Modal */}
      <Modal
        visible={showMethodModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowMethodModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Calculation Method</Text>
              <TouchableOpacity onPress={() => setShowMethodModal(false)}>
                <Ionicons name="close" size={24} color={COLORS.text} />
              </TouchableOpacity>
            </View>
            
            <FlatList
              data={CALCULATION_METHODS}
              keyExtractor={(item) => item.id.toString()}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={[
                    styles.methodItem,
                    calculationMethod === item.id && styles.methodItemSelected
                  ]}
                  onPress={() => saveCalculationMethod(item.id)}
                >
                  <View style={styles.methodInfo}>
                    <Text style={[
                      styles.methodName,
                      calculationMethod === item.id && styles.methodNameSelected
                    ]}>
                      {item.short}
                    </Text>
                    <Text style={styles.methodDescription}>{item.name}</Text>
                  </View>
                  {calculationMethod === item.id && (
                    <Ionicons name="checkmark-circle" size={24} color={COLORS.secondary} />
                  )}
                </TouchableOpacity>
              )}
              style={styles.methodList}
            />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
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
    color: COLORS.textSecondary,
    fontSize: 14,
    marginTop: 4,
  },
  section: {
    marginBottom: 24,
    paddingHorizontal: 16,
  },
  sectionTitle: {
    color: COLORS.secondary,
    fontSize: 14,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 12,
  },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 12,
    padding: 16,
    marginBottom: 10,
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  cardInfo: {
    marginLeft: 12,
    flex: 1,
  },
  cardLabel: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '600',
  },
  cardValue: {
    color: COLORS.secondary,
    fontSize: 14,
    fontWeight: '600',
    marginTop: 2,
  },
  cardSubvalue: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primary,
    paddingVertical: 14,
    borderRadius: 12,
    marginBottom: 10,
  },
  buttonOutline: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: COLORS.secondary,
  },
  buttonText: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 8,
  },
  buttonTextOutline: {
    color: COLORS.secondary,
  },
  minutesContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  minuteButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  minutesValue: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '700',
    marginHorizontal: 16,
    minWidth: 30,
    textAlign: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: COLORS.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '80%',
    paddingBottom: Platform.OS === 'ios' ? 34 : 24,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.cardLight,
  },
  modalTitle: {
    color: COLORS.text,
    fontSize: 20,
    fontWeight: '700',
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.cardLight,
    margin: 16,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  searchInput: {
    flex: 1,
    color: COLORS.text,
    fontSize: 16,
    paddingVertical: 12,
    marginLeft: 8,
  },
  cityList: {
    maxHeight: 400,
  },
  cityItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.cardLight,
  },
  cityInfo: {
    marginLeft: 12,
  },
  cityName: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '600',
  },
  cityCountry: {
    color: COLORS.textSecondary,
    fontSize: 14,
    marginTop: 2,
  },
  emptyText: {
    color: COLORS.textSecondary,
    fontSize: 14,
    textAlign: 'center',
    marginTop: 24,
  },
  methodList: {
    maxHeight: 500,
  },
  methodItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.cardLight,
  },
  methodItemSelected: {
    backgroundColor: COLORS.primary + '30',
  },
  methodInfo: {
    flex: 1,
  },
  methodName: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '600',
  },
  methodNameSelected: {
    color: COLORS.secondary,
  },
  methodDescription: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 4,
  },
});
