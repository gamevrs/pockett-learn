import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Platform } from 'react-native';

import { simGroups, visualLabOf } from '~/lib/catalog';
import { useCatalogStore } from '~/state/catalog';
import { useTheme } from '~/theme';
import { EmptyState, ListRow, ListSection, Screen } from '~/ui';

/** The Visual Lab: every simulator, grouped by topic, searchable from the header. One tap opens one simulator. */
export default function VisualLab() {
  const { colors } = useTheme();
  const catalog = useCatalogStore((s) => s.catalog);
  const lab = visualLabOf(catalog);
  const [query, setQuery] = useState('');
  const groups = simGroups(lab?.sims ?? [], query);

  return (
    <>
      <Stack.Screen
        options={{
          headerSearchBarOptions: {
            placeholder: 'Search simulators',
            onChangeText: (e) => setQuery(e.nativeEvent.text),
            onCancelButtonPress: () => setQuery(''),
            onClose: () => setQuery(''),
            autoCapitalize: 'none',
            hideWhenScrolling: false,
            tintColor: colors.brand,
            textColor: colors.text,
            hintTextColor: colors.textTertiary,
            headerIconColor: colors.text,
            barTintColor: Platform.OS === 'android' ? colors.surface : undefined,
          },
        }}
      />
      <Screen keyboard testID="visual-lab">
        {!lab ? (
          <EmptyState icon="chartLine" title="Visual Lab is not available yet" body="Connect to the internet and pull to refresh Learn." />
        ) : groups.length ? (
          groups.map((g) => (
            <ListSection key={g.id} title={g.title}>
              {g.sims.map((sim, i) => (
                <ListRow key={sim.slug} label={sim.title} detail={sim.summary} onPress={() => router.push({ pathname: '/visualize/[slug]', params: { slug: sim.slug } })} last={i === g.sims.length - 1} />
              ))}
            </ListSection>
          ))
        ) : (
          <EmptyState icon="search" title="No simulators found" body={`Nothing matches "${query.trim()}". Try a shorter word, like "sort" or "tree".`} />
        )}
      </Screen>
    </>
  );
}
