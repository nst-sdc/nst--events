import React, { useMemo, useState } from 'react';
import { Modal, Text, TouchableOpacity, View } from 'react-native';
import { toQR } from 'toqr';

const PUBLIC_TOKEN_PATTERN = /^[a-z0-9_-]{22,64}$/;

export function buildMobilePublicProfileUrl(web?: string, token?: string | null): string | null {
  if (!token || !PUBLIC_TOKEN_PATTERN.test(token)) return null;
  if (!web || !/^https:\/\/[^/?#@\\\s]+\/?$/.test(web)) return null;
  try {
    const parsed = new URL(web);
    if (!parsed.hostname || parsed.origin !== web.replace(/\/$/, '')) return null;
    return `${parsed.origin}/tekron/p/${token}`;
  } catch {
    return null;
  }
}

function QRMatrix({ matrix, moduleSize, label, testID }: { matrix: Uint8Array; moduleSize: number; label: string; testID: string }) {
  const size = Math.sqrt(matrix.length);
  const quiet = moduleSize * 4;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      testID={testID}
      style={{ alignSelf: 'center', padding: quiet, backgroundColor: '#ffffff', borderRadius: 8 }}
    >
      {Array.from({ length: size }, (_, y) => {
        const runs = [];
        for (let x = 0; x < size;) {
          const from = x;
          const dark = matrix[y * size + x++];
          while (x < size && matrix[y * size + x] === dark) x++;
          runs.push(
            <View
              key={from}
              style={{
                height: moduleSize,
                width: (x - from) * moduleSize,
                backgroundColor: dark ? '#000000' : '#ffffff',
              }}
            />,
          );
        }
        return (
          <View key={y} style={{ flexDirection: 'row' }}>
            {runs}
          </View>
        );
      })}
    </View>
  );
}

export function TekronProfileQR({ publicToken }: { publicToken?: string | null }) {
  const [enlarged, setEnlarged] = useState(false);
  const url = buildMobilePublicProfileUrl(process.env.EXPO_PUBLIC_WEB_APP_URL, publicToken);
  const matrix = useMemo(() => (url ? toQR(url, 1) : undefined), [url]);

  if (!url || !matrix) {
    return (
      <Text style={{ color: '#9ca3af', fontSize: 12 }}>
        Permanent profile QR is unavailable right now.
      </Text>
    );
  }

  return (
    <View style={{ alignItems: 'center', gap: 10 }}>
      <QRMatrix
        matrix={matrix}
        moduleSize={4}
        label="Permanent Tekron profile QR code"
        testID="tekron-profile-qr"
      />
      <Text selectable style={{ fontSize: 11, color: '#9ca3af', textAlign: 'center' }}>
        {url}
      </Text>
      <TouchableOpacity
        accessibilityRole="button"
        onPress={() => setEnlarged(true)}
        style={{ paddingVertical: 10, paddingHorizontal: 16, minHeight: 44 }}
      >
        <Text style={{ fontWeight: '700', color: '#60a5fa' }}>Enlarge QR</Text>
      </TouchableOpacity>
      <Modal visible={enlarged} transparent animationType="fade" onRequestClose={() => setEnlarged(false)}>
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(0,0,0,0.85)',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
            gap: 16,
          }}
        >
          <Text style={{ color: '#ffffff', fontSize: 16, fontWeight: '700' }}>
            Permanent Profile QR
          </Text>
          <QRMatrix
            matrix={matrix}
            moduleSize={6}
            label="Enlarged permanent Tekron profile QR code"
            testID="tekron-profile-qr-enlarged"
          />
          <Text selectable style={{ color: '#d4d4d8', fontSize: 11, textAlign: 'center' }}>
            {url}
          </Text>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => setEnlarged(false)}
            style={{ paddingVertical: 12, paddingHorizontal: 20, minHeight: 48 }}
          >
            <Text style={{ color: '#ffffff', fontWeight: '700' }}>Close</Text>
          </TouchableOpacity>
        </View>
      </Modal>
    </View>
  );
}
