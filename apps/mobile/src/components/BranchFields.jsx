import { PRESET_AREAS } from '@loot/shared';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Chip, TextField } from '@/components/ui';
import { useFeedLocation } from '@/lib/location';
import { colors, font, space } from '@/theme';

/**
 * A branch's fields (name, address, optionally hours and phone) and its pin: GPS or a preset area.
 * Used by business onboarding and the Branches screen; checkBranchForm (@loot/shared) checks them.
 * `errors` is keyed by branch field (name, address, latitude, hours, phone).
 * @param {{ value: ReturnType<import('@loot/shared').emptyBranchForm>, onChange: (next: object) => void,
 *   errors: Record<string, string>, withContact?: boolean }} props
 */
export function BranchFields({ value, onChange, errors, withContact = false }) {
  const { locateWithGps } = useFeedLocation();
  const [pinProblem, setPinProblem] = useState(null);
  const set = (key) => (text) => onChange({ ...value, [key]: text });
  const { spot } = value;

  async function pinHere() {
    setPinProblem(null);
    const result = await locateWithGps();
    if (result.ok) onChange({ ...value, spot: result.location });
    else setPinProblem('Couldn’t read GPS. Pick the nearest area instead.');
  }

  return (
    <>
      <TextField
        label="Branch name"
        value={value.name}
        onChangeText={set('name')}
        placeholder="Indiranagar"
        error={errors.name}
      />
      <TextField
        label="Address"
        value={value.address}
        onChangeText={set('address')}
        placeholder="100 Feet Rd, Indiranagar"
        error={errors.address}
      />
      {withContact ? (
        <View style={styles.row}>
          <TextField
            style={styles.half}
            label="Hours (optional)"
            value={value.hours}
            onChangeText={set('hours')}
            placeholder="9 am – 11 pm"
            error={errors.hours}
          />
          <TextField
            style={styles.half}
            label="Phone (optional)"
            value={value.phone}
            onChangeText={set('phone')}
            keyboardType="phone-pad"
            error={errors.phone}
          />
        </View>
      ) : null}

      <Text style={font.label}>Pin on the map</Text>
      <View style={styles.wrap}>
        <Chip
          label="Where I am now"
          selected={spot?.source === 'gps'}
          color={colors.pro}
          onPress={pinHere}
        />
        {PRESET_AREAS.map((area) => (
          <Chip
            key={area.label}
            label={area.label}
            selected={spot?.source !== 'gps' && spot?.label === area.label}
            color={colors.pro}
            onPress={() =>
              onChange({ ...value, spot: { ...area, source: 'manual' } })
            }
          />
        ))}
      </View>
      <Text style={font.small}>
        {spot
          ? `Pinned at ${spot.latitude.toFixed(4)}, ${spot.longitude.toFixed(4)}`
          : 'Not pinned yet'}
      </Text>
      {pinProblem || errors.latitude ? (
        <Text style={styles.error}>
          {pinProblem ?? 'Choose where this branch is'}
        </Text>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.md },
  half: { flex: 1 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  error: { color: colors.danger, fontSize: 13 },
});
