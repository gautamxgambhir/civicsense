import { router } from 'expo-router';
import { MapPinOff } from 'lucide-react-native';
import { Button } from '~/components/ui/Button';
import { Screen, ScreenHeader } from '~/components/ui/Screen';
import { EmptyState } from '~/components/ui/States';

export default function NotFound() {
  return (
    <Screen>
      <ScreenHeader />
      <EmptyState icon={MapPinOff} title="This page does not exist" body="The link may be old or mistyped."
        action={<Button label="Go to the feed" variant="primary" onPress={() => router.replace('/')} />} />
    </Screen>
  );
}
