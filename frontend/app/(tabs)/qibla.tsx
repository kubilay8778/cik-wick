import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Dimensions,
  Platform,
  ActivityIndicator,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { Magnetometer, MagnetometerMeasurement } from 'expo-sensors';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  interpolate,
} from 'react-native-reanimated';
import Constants from 'expo-constants';

const { width } = Dimensions.get('window');
const COMPASS_SIZE = width * 0.75;

const COLORS = {
  primary: '#1B4D3E',
  secondary: '#C9A227',
  background: '#0D1B2A',
  card: '#1B2838',
  text: '#FFFFFF',
  textSecondary: '#A0AEC0',
  accent: '#2E8B57',
  kaaba: '#FFD700',
};

const API_BASE = Constants.expoConfig?.extra?.apiUrl || '';

export default function QiblaScreen() {
  const [loading, setLoading] = useState(true);
  const [magnetometerAvailable, setMagnetometerAvailable] = useState(true);
  const [qiblaDirection, setQiblaDirection] = useState<number>(0);
  const [compassHeading, setCompassHeading] = useState<number>(0);
  const [location, setLocation] = useState<{ lat: number; lon: number } | null>(null);
  const [locationName, setLocationName] = useState<string>('');
  const [accuracy, setAccuracy] = useState<'low' | 'medium' | 'high'>('medium');
  const [compassDirection, setCompassDirection] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  const rotation = useSharedValue(0);
  const qiblaRotation = useSharedValue(0);

  // Animated style for compass
  const compassStyle = useAnimatedStyle(() => {
    return {
      transform: [{ rotate: `${-rotation.value}deg` }],
    };
  });

  // Animated style for Qibla indicator
  const qiblaStyle = useAnimatedStyle(() => {
    const angle = qiblaRotation.value - rotation.value;
    return {
      transform: [{ rotate: `${angle}deg` }],
    };
  });

  // Calculate heading from magnetometer data
  const calculateHeading = (magnetometer: MagnetometerMeasurement): number => {
    let { x, y } = magnetometer;
    let angle = 0;

    if (Math.atan2(y, x) >= 0) {
      angle = Math.atan2(y, x) * (180 / Math.PI);
    } else {
      angle = (Math.atan2(y, x) + 2 * Math.PI) * (180 / Math.PI);
    }

    // Adjust for device orientation
    return Math.round(angle);
  };

  // Get compass direction label
  const getCompassDirection = (heading: number): string => {
    const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const index = Math.round(heading / 45) % 8;
    return directions[index];
  };

  // Fetch Qibla direction from API
  const fetchQiblaDirection = useCallback(async (lat: number, lon: number) => {
    try {
      const response = await axios.get(`${API_BASE}/api/qibla`, {
        params: { latitude: lat, longitude: lon },
        timeout: 10000,
      });

      const direction = response.data.direction;
      setQiblaDirection(direction);
      qiblaRotation.value = withSpring(direction, { damping: 20 });

      // Cache for offline use
      await AsyncStorage.setItem('cachedQiblaDirection', direction.toString());
      await AsyncStorage.setItem('cachedQiblaLocation', JSON.stringify({ lat, lon }));

      setError(null);
    } catch (err) {
      console.error('Error fetching Qibla direction:', err);

      // Try to load from cache
      const cached = await AsyncStorage.getItem('cachedQiblaDirection');
      if (cached) {
        const direction = parseFloat(cached);
        setQiblaDirection(direction);
        qiblaRotation.value = direction;
        setError('Using cached Qibla direction (offline)');
      } else {
        // Calculate locally as fallback
        const calculatedDirection = calculateQiblaLocally(lat, lon);
        setQiblaDirection(calculatedDirection);
        qiblaRotation.value = calculatedDirection;
        setError('Using calculated Qibla direction');
      }
    }
  }, []);

  // Local Qibla calculation (fallback)
  const calculateQiblaLocally = (lat: number, lon: number): number => {
    const kaabaLat = 21.4225;
    const kaabaLon = 39.8262;

    const lat1 = (lat * Math.PI) / 180;
    const lon1 = (lon * Math.PI) / 180;
    const lat2 = (kaabaLat * Math.PI) / 180;
    const lon2 = (kaabaLon * Math.PI) / 180;

    const dLon = lon2 - lon1;

    const x = Math.sin(dLon) * Math.cos(lat2);
    const y = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);

    let qibla = (Math.atan2(x, y) * 180) / Math.PI;
    qibla = (qibla + 360) % 360;

    return Math.round(qibla * 100) / 100;
  };

  // Initialize location
  const initializeLocation = useCallback(async () => {
    try {
      // Check for saved location
      const savedLat = await AsyncStorage.getItem('savedLatitude');
      const savedLon = await AsyncStorage.getItem('savedLongitude');

      if (savedLat && savedLon) {
        const lat = parseFloat(savedLat);
        const lon = parseFloat(savedLon);
        setLocation({ lat, lon });

        const savedName = await AsyncStorage.getItem('locationName');
        if (savedName) setLocationName(savedName);

        await fetchQiblaDirection(lat, lon);
        return;
      }

      // Request location permission
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setError('Location permission required for Qibla direction');
        setLoading(false);
        return;
      }

      const loc = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      const { latitude, longitude } = loc.coords;
      setLocation({ lat: latitude, lon: longitude });

      // Get location name
      try {
        const [result] = await Location.reverseGeocodeAsync({ latitude, longitude });
        if (result) {
          const name = `${result.city || result.district || 'Unknown'}, ${result.country || ''}`;
          setLocationName(name);
        }
      } catch (e) {
        console.error('Reverse geocode error:', e);
      }

      await fetchQiblaDirection(latitude, longitude);
    } catch (err) {
      console.error('Error initializing location:', err);
      setError('Unable to get location');
    } finally {
      setLoading(false);
    }
  }, [fetchQiblaDirection]);

  // Initialize magnetometer
  useEffect(() => {
    let subscription: { remove: () => void } | null = null;

    const setupMagnetometer = async () => {
      try {
        const available = await Magnetometer.isAvailableAsync();
        setMagnetometerAvailable(available);

        if (!available) {
          console.log('Magnetometer not available');
          return;
        }

        // Set update interval (100ms for smooth animation)
        Magnetometer.setUpdateInterval(100);

        subscription = Magnetometer.addListener((data) => {
          const heading = calculateHeading(data);
          setCompassHeading(heading);
          setCompassDirection(getCompassDirection(heading));
          rotation.value = withSpring(heading, { damping: 20, stiffness: 90 });

          // Calculate accuracy based on magnetic field strength
          const magnitude = Math.sqrt(data.x ** 2 + data.y ** 2 + data.z ** 2);
          if (magnitude < 25) {
            setAccuracy('low');
          } else if (magnitude < 65) {
            setAccuracy('medium');
          } else {
            setAccuracy('high');
          }
        });
      } catch (err) {
        console.error('Magnetometer error:', err);
        setMagnetometerAvailable(false);
      }
    };

    setupMagnetometer();
    initializeLocation();

    return () => {
      if (subscription) {
        subscription.remove();
      }
    };
  }, [initializeLocation]);

  // Check if facing Qibla (within 5 degrees)
  const isFacingQibla = (): boolean => {
    const diff = Math.abs(compassHeading - qiblaDirection);
    return diff < 5 || diff > 355;
  };

  const refreshLocation = async () => {
    setLoading(true);
    try {
      const loc = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });
      const { latitude, longitude } = loc.coords;
      setLocation({ lat: latitude, lon: longitude });
      await fetchQiblaDirection(latitude, longitude);
    } catch (err) {
      Alert.alert('Error', 'Unable to refresh location');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <View style={[styles.container, styles.centered]}>
        <ActivityIndicator size="large" color={COLORS.secondary} />
        <Text style={styles.loadingText}>Calibrating compass...</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.content}>
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.title}>Qibla Compass</Text>
          {locationName && (
            <View style={styles.locationRow}>
              <Ionicons name="location" size={16} color={COLORS.secondary} />
              <Text style={styles.locationText}>{locationName}</Text>
            </View>
          )}
        </View>

        {/* Accuracy Indicator */}
        <View style={styles.accuracyContainer}>
          <View style={[
            styles.accuracyDot,
            { backgroundColor: accuracy === 'high' ? '#4CAF50' : accuracy === 'medium' ? '#FFC107' : '#F44336' }
          ]} />
          <Text style={styles.accuracyText}>
            {accuracy === 'high' ? 'High Accuracy' : accuracy === 'medium' ? 'Medium Accuracy' : 'Low Accuracy - Calibrate'}
          </Text>
        </View>

        {/* Compass Container */}
        <View style={styles.compassContainer}>
          {/* Compass Background */}
          <Animated.View style={[styles.compass, compassStyle]}>
            {/* Cardinal Directions */}
            <View style={[styles.cardinalLabel, styles.north]}>
              <Text style={styles.cardinalText}>N</Text>
            </View>
            <View style={[styles.cardinalLabel, styles.east]}>
              <Text style={styles.cardinalTextSmall}>E</Text>
            </View>
            <View style={[styles.cardinalLabel, styles.south]}>
              <Text style={styles.cardinalTextSmall}>S</Text>
            </View>
            <View style={[styles.cardinalLabel, styles.west]}>
              <Text style={styles.cardinalTextSmall}>W</Text>
            </View>

            {/* Compass Circle */}
            <View style={styles.compassCircle}>
              {/* Degree Markers */}
              {[...Array(72)].map((_, i) => (
                <View
                  key={i}
                  style={[
                    styles.degreeMark,
                    i % 6 === 0 ? styles.majorMark : styles.minorMark,
                    { transform: [{ rotate: `${i * 5}deg` }] },
                  ]}
                />
              ))}
            </View>
          </Animated.View>

          {/* Qibla Direction Indicator */}
          <Animated.View style={[styles.qiblaIndicator, qiblaStyle]}>
            <View style={styles.qiblaArrow}>
              <Ionicons name="navigate" size={40} color={COLORS.kaaba} />
            </View>
            <View style={styles.kaabaIcon}>
              <View style={styles.kaabaSquare}>
                <Text style={styles.kaabaText}>Ka'aba</Text>
              </View>
            </View>
          </Animated.View>

          {/* Center Point */}
          <View style={styles.centerPoint}>
            <View style={[
              styles.centerDot,
              isFacingQibla() && styles.centerDotActive
            ]} />
          </View>

          {/* Fixed North Pointer */}
          <View style={styles.fixedNorthPointer}>
            <Ionicons name="caret-up" size={24} color={COLORS.secondary} />
          </View>
        </View>

        {/* Info Cards */}
        <View style={styles.infoContainer}>
          <View style={styles.infoCard}>
            <Text style={styles.infoLabel}>Compass Heading</Text>
            <Text style={styles.infoValue}>{compassHeading}° {compassDirection}</Text>
          </View>
          <View style={styles.infoCard}>
            <Text style={styles.infoLabel}>Qibla Direction</Text>
            <Text style={styles.infoValue}>{qiblaDirection}°</Text>
          </View>
        </View>

        {/* Status Message */}
        <View style={[
          styles.statusContainer,
          isFacingQibla() && styles.statusContainerActive
        ]}>
          <Ionicons
            name={isFacingQibla() ? 'checkmark-circle' : 'arrow-forward-circle'}
            size={24}
            color={isFacingQibla() ? '#4CAF50' : COLORS.textSecondary}
          />
          <Text style={[
            styles.statusText,
            isFacingQibla() && styles.statusTextActive
          ]}>
            {isFacingQibla()
              ? "You're facing the Qibla!"
              : `Turn ${Math.round(qiblaDirection - compassHeading + 360) % 360 < 180 ? 'right' : 'left'} to face Qibla`}
          </Text>
        </View>

        {/* Error/Warning */}
        {error && (
          <View style={styles.errorContainer}>
            <Ionicons name="information-circle" size={18} color="#FFA500" />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        {!magnetometerAvailable && (
          <View style={styles.warningContainer}>
            <Ionicons name="warning" size={18} color="#FFA500" />
            <Text style={styles.warningText}>
              Compass sensor not available. Qibla direction shown is {qiblaDirection}° from North.
            </Text>
          </View>
        )}

        {/* Refresh Button */}
        <TouchableOpacity style={styles.refreshButton} onPress={refreshLocation}>
          <Ionicons name="refresh" size={20} color={COLORS.text} />
          <Text style={styles.refreshText}>Refresh Location</Text>
        </TouchableOpacity>
      </View>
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
  content: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  header: {
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 8,
  },
  title: {
    color: COLORS.text,
    fontSize: 24,
    fontWeight: '700',
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
  },
  locationText: {
    color: COLORS.textSecondary,
    fontSize: 14,
    marginLeft: 6,
  },
  accuracyContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  accuracyDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: 8,
  },
  accuracyText: {
    color: COLORS.textSecondary,
    fontSize: 12,
  },
  compassContainer: {
    width: COMPASS_SIZE,
    height: COMPASS_SIZE,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  compass: {
    width: COMPASS_SIZE,
    height: COMPASS_SIZE,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'absolute',
  },
  compassCircle: {
    width: COMPASS_SIZE - 40,
    height: COMPASS_SIZE - 40,
    borderRadius: (COMPASS_SIZE - 40) / 2,
    borderWidth: 3,
    borderColor: COLORS.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  degreeMark: {
    position: 'absolute',
    top: 0,
    left: '50%',
    marginLeft: -1,
    transformOrigin: 'center bottom',
  },
  majorMark: {
    width: 2,
    height: 15,
    backgroundColor: COLORS.secondary,
  },
  minorMark: {
    width: 1,
    height: 8,
    backgroundColor: COLORS.textSecondary,
  },
  cardinalLabel: {
    position: 'absolute',
  },
  north: {
    top: 0,
  },
  east: {
    right: 5,
  },
  south: {
    bottom: 0,
  },
  west: {
    left: 5,
  },
  cardinalText: {
    color: COLORS.secondary,
    fontSize: 24,
    fontWeight: '700',
  },
  cardinalTextSmall: {
    color: COLORS.textSecondary,
    fontSize: 18,
    fontWeight: '600',
  },
  qiblaIndicator: {
    position: 'absolute',
    width: COMPASS_SIZE,
    height: COMPASS_SIZE,
    justifyContent: 'flex-start',
    alignItems: 'center',
  },
  qiblaArrow: {
    marginTop: 20,
  },
  kaabaIcon: {
    position: 'absolute',
    top: 55,
  },
  kaabaSquare: {
    backgroundColor: COLORS.kaaba,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
  },
  kaabaText: {
    color: COLORS.background,
    fontSize: 10,
    fontWeight: '700',
  },
  centerPoint: {
    position: 'absolute',
  },
  centerDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: COLORS.card,
    borderWidth: 3,
    borderColor: COLORS.secondary,
  },
  centerDotActive: {
    backgroundColor: '#4CAF50',
    borderColor: '#4CAF50',
  },
  fixedNorthPointer: {
    position: 'absolute',
    top: -10,
  },
  infoContainer: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    width: '100%',
    marginTop: 24,
  },
  infoCard: {
    backgroundColor: COLORS.card,
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 12,
    alignItems: 'center',
    minWidth: 140,
  },
  infoLabel: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginBottom: 4,
  },
  infoValue: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '700',
  },
  statusContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.card,
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 12,
    marginTop: 16,
  },
  statusContainerActive: {
    backgroundColor: '#4CAF5020',
    borderWidth: 1,
    borderColor: '#4CAF50',
  },
  statusText: {
    color: COLORS.textSecondary,
    fontSize: 14,
    marginLeft: 10,
  },
  statusTextActive: {
    color: '#4CAF50',
    fontWeight: '600',
  },
  errorContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    paddingHorizontal: 16,
  },
  errorText: {
    color: '#FFA500',
    fontSize: 12,
    marginLeft: 8,
  },
  warningContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFA50020',
    padding: 12,
    borderRadius: 8,
    marginTop: 16,
    marginHorizontal: 16,
  },
  warningText: {
    color: '#FFA500',
    fontSize: 12,
    marginLeft: 8,
    flex: 1,
  },
  refreshButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.primary,
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 24,
    marginTop: 16,
  },
  refreshText: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 8,
  },
});
