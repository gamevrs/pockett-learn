import { router, Stack, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';

import { EmbedView } from '~/components/EmbedView';
import { HeaderIconButton } from '~/components/HeaderIconButton';
import { openSitePath } from '~/components/open-site-path';
import { visualLabOf } from '~/lib/catalog';
import { useCatalogStore } from '~/state/catalog';
import { useTheme } from '~/theme';

/** One Visual Lab simulator: the site's chrome-less page under a native header that carries its title. */
export default function Simulator() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { colors } = useTheme();
  const sim = useCatalogStore((s) => visualLabOf(s.catalog)?.sims.find((x) => x.slug === slug));
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => sub.remove();
  }, []);

  return (
    <View style={[styles.fill, { backgroundColor: colors.background }]}>
      <Stack.Screen
        options={{
          title: sim?.title ?? 'Simulator',
          headerTransparent: false,
          headerStyle: { backgroundColor: colors.background },
          headerLeft: () => <HeaderIconButton icon="close" label="Close simulator" onPress={close} />,
        }}
      />
      <EmbedView
        path={sim?.path ?? `/visualize/${slug}`}
        loadingLabel="Opening the simulator"
        onMessage={(msg) => {
          if (msg.type === 'external') WebBrowser.openBrowserAsync(msg.url);
          if (msg.type === 'close') close();
          if (msg.type === 'navigate') openSitePath(msg.path, { fromModal: true });
        }}
        onNavigateAway={(url) => {
          WebBrowser.openBrowserAsync(url);
          return false;
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
