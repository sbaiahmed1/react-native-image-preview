import { Profiler, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Image, type ImageSource } from 'expo-image';
import {
  GestureDetector,
  GestureHandlerRootView,
  usePanGesture,
} from 'react-native-gesture-handler';
import Animated, {
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';

import { Presenter } from '../../src/native/Presenter';
import { Trigger } from '../../src/native/Trigger';
import {
  Viewer,
  type ViewerHandle,
  type ViewerItem,
} from '../../src/native/Viewer';

interface Photo {
  key: string;
  title: string;
  thumbnail: number;
  /** null for the custom page. */
  source: ImageSource | number | null;
  size: ViewerItem['size'];
}

const drawn = (
  title: string,
  source: number,
  width: number,
  height: number
) => ({ title, source, thumbnail: source, size: { width, height } });

const dunes = drawn(
  'Dunes at dusk',
  require('../assets/photos/dunes.jpg'),
  2400,
  1600
);
const towers = drawn(
  'Towers at night',
  require('../assets/photos/towers.jpg'),
  1500,
  2000
);
const map = drawn('City map', require('../assets/photos/map.jpg'), 2000, 2000);
const lake = drawn(
  'Boat on a lake',
  require('../assets/photos/lake.jpg'),
  3000,
  1000
);
const card = drawn(
  'Test card',
  require('../assets/photos/card.jpg'),
  1500,
  2000
);

const PHOTOS: Photo[] = [
  dunes,
  towers,
  map,
  lake,
  card,
  { ...lake, title: 'Photo of unknown size', size: null },
  { ...card, title: 'Custom page', source: null, size: null },
  {
    ...dunes,
    title: 'Photo with a square thumbnail',
    thumbnail: require('../assets/photos/dunes-square.jpg'),
  },
  {
    ...towers,
    title: 'Photo that never loads',
    source: { uri: 'https://example.invalid/photo.jpg' },
  },
  dunes,
  towers,
  map,
].map((photo, i) => ({ ...photo, key: `${i + 1}` }));

const ROWS = Array.from({ length: 40 }, (_, i) => `row ${i + 1}`);

/** The thumbnails of the grid and the photos of the viewer belong together. */
const GROUP = 'grid';

/** How high the text field and the buttons of the chrome are. */
const CHROME_HEIGHT = 110;

function Button({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={styles.button}
    >
      <Text style={styles.buttonTitle}>{title}</Text>
    </Pressable>
  );
}

/** A page that is no photo: a box that Gesture Handler moves, and rows that scroll and take presses. */
function CustomPage({ onPress }: { onPress: (row: string) => void }) {
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const pan = usePanGesture({
    onUpdate: ({ changeX, changeY }) => {
      'worklet';
      x.value += changeX;
      y.value += changeY;
    },
  });
  const moved = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }],
  }));
  return (
    <View style={styles.custom}>
      <GestureDetector gesture={pan}>
        <Animated.View style={[styles.box, moved]}>
          <Text>Drag me</Text>
        </Animated.View>
      </GestureDetector>
      <ScrollView>
        {ROWS.map((row) => (
          <Pressable
            key={row}
            accessibilityRole="button"
            onPress={() => onPress(row)}
            style={styles.row}
          >
            <Text>{row}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const AnimatedTextInput = Animated.createAnimatedComponent(TextInput);

/** A worklet writes the text, because a commit that shows the number of commits would be one more. */
function StateLine({
  text,
  commits,
}: {
  text: string;
  commits: SharedValue<number>;
}) {
  const animatedProps = useAnimatedProps(() => {
    const line = `${text} c${commits.value}`;
    return { text: line, defaultValue: line };
  });
  return (
    <AnimatedTextInput
      animatedProps={animatedProps}
      editable={false}
      pointerEvents="none"
      style={styles.state}
    />
  );
}

export default function ViewerScreen({ onBack }: { onBack: () => void }) {
  const [photos, setPhotos] = useState(PHOTOS);
  const [visible, setVisible] = useState(false);
  const [{ index, scale, event }, setState] = useState({
    index: 0,
    scale: 1,
    event: '',
  });
  const [insets, setInsets] = useState({
    top: 0,
    left: 0,
    bottom: 0,
    right: 0,
  });
  const viewer = useRef<ViewerHandle>(null);
  const added = useRef(0);
  const commits = useSharedValue(0);

  const log = (name: string) => setState((last) => ({ ...last, event: name }));

  const open = (tapped: number) => {
    commits.value = 0;
    setState({ index: tapped, scale: 1, event: 'open' });
    setVisible(true);
  };

  const countCommit = () =>
    commits.modify((count) => {
      'worklet';
      return count + 1;
    });

  const threeMore = () =>
    [dunes, towers, map].map((photo) => {
      added.current++;
      return { ...photo, key: `added ${added.current}` };
    });

  const pages = photos.map<ViewerItem>(({ key, title, source, size }, i) => ({
    key,
    size,
    fillsPage: source === null,
    zoomable: source !== null,
    announcement: `${i + 1} of ${photos.length}, ${title}`,
    render: () =>
      source === null ? (
        <CustomPage onPress={log} />
      ) : (
        <Image
          source={source}
          accessibilityLabel={title}
          contentFit="contain"
          style={styles.fill}
        />
      ),
  }));

  const place = `${Math.min(index + 1, photos.length)}/${photos.length}`;

  const chrome = (
    <View
      pointerEvents="box-none"
      style={[
        styles.chrome,
        {
          paddingTop: insets.top,
          paddingLeft: insets.left,
          paddingBottom: insets.bottom,
          paddingRight: insets.right,
        },
      ]}
    >
      <View style={styles.bar}>
        <Button title="Close" onPress={() => viewer.current?.close()} />
      </View>
      <View>
        <TextInput
          placeholder="Comment"
          placeholderTextColor="#aaa"
          style={styles.input}
        />
        <View style={styles.bar}>
          <Button
            title="Add 3 before"
            onPress={() => setPhotos([...threeMore(), ...photos])}
          />
          <Button
            title="Add 3 after"
            onPress={() => setPhotos([...photos, ...threeMore()])}
          />
          <Button
            title="Remove"
            onPress={() => setPhotos(photos.filter((_, i) => i !== index))}
          />
        </View>
      </View>
    </View>
  );

  // Beside the viewer, because the chrome fades when a person zooms.
  const testBar = (
    <View
      pointerEvents="box-none"
      style={[styles.testBar, { bottom: insets.bottom + CHROME_HEIGHT }]}
    >
      <StateLine
        text={`${place} z${scale.toFixed(2)} ${event}`}
        commits={commits}
      />
      <View pointerEvents="box-none" style={styles.bar}>
        <Button
          title="Next"
          onPress={() => viewer.current?.goTo(index + 1, true)}
        />
        <Button title="Zoom in" onPress={() => viewer.current?.zoomIn()} />
        <Button title="Zoom out" onPress={() => viewer.current?.zoomOut()} />
        <Button title="Reset" onPress={() => viewer.current?.resetZoom()} />
        <Button
          title="Go to 7"
          onPress={() => viewer.current?.goTo(6, false)}
        />
      </View>
    </View>
  );

  return (
    <>
      <ScrollView contentContainerStyle={styles.grid}>
        <View style={styles.back}>
          <Button title="Back" onPress={onBack} />
        </View>
        {photos.map(({ key, title, thumbnail }, i) => (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityLabel={title}
            onPress={() => open(i)}
          >
            <Trigger group={GROUP} photo={key}>
              <Image
                source={thumbnail}
                contentFit="cover"
                style={styles.thumbnail}
              />
            </Trigger>
          </Pressable>
        ))}
      </ScrollView>
      <Presenter visible={visible} onRequestClose={() => setVisible(false)}>
        <GestureHandlerRootView style={styles.fill}>
          <Profiler id="viewer" onRender={countCommit}>
            <Viewer
              ref={viewer}
              pages={pages}
              initialIndex={index}
              triggerGroup={GROUP}
              chrome={chrome}
              onOpened={() => log('opened')}
              onIndexChange={(next) =>
                setState({ index: next, scale: 1, event: 'page' })
              }
              onZoomSettled={(zoom) =>
                setState((last) => ({
                  ...last,
                  scale: zoom.scale,
                  event: 'zoom',
                }))
              }
              onTap={() => log('tap')}
              onLongPress={() => log('long press')}
              onCloseRequest={({ reason }) => log(`close by ${reason}`)}
              onClosed={() => setVisible(false)}
              onInsetsChange={({ nativeEvent }) => {
                const { top, left, bottom, right } = nativeEvent;
                setInsets({ top, left, bottom, right });
              }}
            />
          </Profiler>
          {testBar}
        </GestureHandlerRootView>
      </Presenter>
    </>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 12,
    paddingVertical: 80,
  },
  back: {
    width: '100%',
    alignItems: 'center',
  },
  thumbnail: {
    width: 96,
    height: 96,
    borderRadius: 12,
  },
  chrome: {
    flex: 1,
    justifyContent: 'space-between',
  },
  testBar: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
  bar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    padding: 12,
  },
  button: {
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#333',
  },
  buttonTitle: {
    color: '#fff',
  },
  state: {
    marginHorizontal: 12,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#333',
    color: '#fff',
  },
  input: {
    marginHorizontal: 12,
    padding: 12,
    borderRadius: 10,
    backgroundColor: '#222',
    color: '#fff',
  },
  custom: {
    flex: 1,
    paddingVertical: 120,
    backgroundColor: '#fff',
  },
  box: {
    width: 96,
    height: 96,
    margin: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: '#fc6',
  },
  row: {
    padding: 16,
  },
});
