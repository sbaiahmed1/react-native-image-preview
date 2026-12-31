import { Button, Text, View } from 'react-native';

export default function ViewerScreen({ onBack }: { onBack: () => void }) {
  return (
    <View>
      <Button title="Back" onPress={onBack} />
      <Text>The viewer runs on iOS and Android only.</Text>
    </View>
  );
}
