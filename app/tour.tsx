import { router } from 'expo-router';
import { Tour } from '../src/components/tour';

export default function ReplayTour() {
  return (
    <Tour
      replay
      onDone={() => (router.canGoBack() ? router.back() : router.replace('/settings'))}
    />
  );
}
