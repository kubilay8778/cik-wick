import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';

const API_BASE = process.env.EXPO_PUBLIC_BACKEND_URL || '';

// Subscription status types
type SubscriptionStatus = 'free' | 'premium' | 'expired' | 'grace_period';

interface SubscriptionState {
  status: SubscriptionStatus;
  isPremium: boolean;
  expiresAt: string | null;
  productId: string | null;
  aiQuestionsToday: number;
  aiQuestionsLimit: number;
  isLoading: boolean;
}

interface SubscriptionContextType extends SubscriptionState {
  checkSubscription: () => Promise<void>;
  incrementAiQuestion: () => Promise<boolean>;
  canAskAiQuestion: () => boolean;
  refreshStatus: () => Promise<void>;
}

const defaultState: SubscriptionState = {
  status: 'free',
  isPremium: false,
  expiresAt: null,
  productId: null,
  aiQuestionsToday: 0,
  aiQuestionsLimit: 5, // Free users get 5 AI questions per day
  isLoading: true,
};

const SubscriptionContext = createContext<SubscriptionContextType | undefined>(undefined);

export function SubscriptionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SubscriptionState>(defaultState);
  const [deviceId, setDeviceId] = useState<string>('');

  useEffect(() => {
    initializeSubscription();
  }, []);

  const initializeSubscription = async () => {
    try {
      // Get device ID
      let id = await AsyncStorage.getItem('deviceId');
      if (!id) {
        id = `device_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        await AsyncStorage.setItem('deviceId', id);
      }
      setDeviceId(id);

      // Load cached subscription status
      const cachedStatus = await AsyncStorage.getItem('subscriptionStatus');
      if (cachedStatus) {
        const parsed = JSON.parse(cachedStatus);
        setState(prev => ({
          ...prev,
          ...parsed,
          isLoading: false,
        }));
      }

      // Load today's AI question count
      const today = new Date().toISOString().split('T')[0];
      const aiCountKey = `aiQuestions_${today}`;
      const aiCount = await AsyncStorage.getItem(aiCountKey);
      if (aiCount) {
        setState(prev => ({
          ...prev,
          aiQuestionsToday: parseInt(aiCount),
        }));
      }

      // Fetch fresh status from server
      await checkSubscriptionFromServer(id);
    } catch (err) {
      console.error('Error initializing subscription:', err);
      setState(prev => ({ ...prev, isLoading: false }));
    }
  };

  const checkSubscriptionFromServer = async (id: string) => {
    try {
      const response = await axios.get(`${API_BASE}/api/subscription/status/${id}`, {
        timeout: 10000,
      });

      const data = response.data;
      const newState: Partial<SubscriptionState> = {
        status: data.status || 'free',
        isPremium: data.status === 'premium' || data.status === 'grace_period',
        expiresAt: data.expires_at,
        productId: data.product_id,
        aiQuestionsLimit: data.status === 'premium' ? 999999 : 5,
        isLoading: false,
      };

      setState(prev => ({ ...prev, ...newState }));

      // Cache the status
      await AsyncStorage.setItem('subscriptionStatus', JSON.stringify(newState));
    } catch (err) {
      console.log('Could not fetch subscription status, using cached/default');
      setState(prev => ({ ...prev, isLoading: false }));
    }
  };

  const checkSubscription = async () => {
    if (deviceId) {
      await checkSubscriptionFromServer(deviceId);
    }
  };

  const refreshStatus = async () => {
    setState(prev => ({ ...prev, isLoading: true }));
    await checkSubscription();
  };

  const incrementAiQuestion = async (): Promise<boolean> => {
    // Premium users have unlimited questions
    if (state.isPremium) {
      return true;
    }

    // Check if free user has remaining questions
    if (state.aiQuestionsToday >= state.aiQuestionsLimit) {
      return false;
    }

    const newCount = state.aiQuestionsToday + 1;
    setState(prev => ({ ...prev, aiQuestionsToday: newCount }));

    // Save to storage
    const today = new Date().toISOString().split('T')[0];
    const aiCountKey = `aiQuestions_${today}`;
    await AsyncStorage.setItem(aiCountKey, newCount.toString());

    return true;
  };

  const canAskAiQuestion = (): boolean => {
    if (state.isPremium) return true;
    return state.aiQuestionsToday < state.aiQuestionsLimit;
  };

  const value: SubscriptionContextType = {
    ...state,
    checkSubscription,
    incrementAiQuestion,
    canAskAiQuestion,
    refreshStatus,
  };

  return (
    <SubscriptionContext.Provider value={value}>
      {children}
    </SubscriptionContext.Provider>
  );
}

export function useSubscription(): SubscriptionContextType {
  const context = useContext(SubscriptionContext);
  if (context === undefined) {
    throw new Error('useSubscription must be used within a SubscriptionProvider');
  }
  return context;
}

// Hook to check if ads should be shown
export function useShowAds(): boolean {
  const { isPremium, isLoading } = useSubscription();
  
  // Don't show ads while loading or if premium
  if (isLoading || isPremium) {
    return false;
  }
  
  return true;
}

export default SubscriptionContext;
