import React, { useEffect, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { toQR } from 'toqr';
import { apiClient } from '../infrastructure/api';

const STATIC_TICKET_TOKEN_PATTERN = /^[a-z0-9]{32,64}$/;

// Static single-entry Tekron event ticket QR. Fetched on demand with no-store
// and never includes personal data or registration IDs in the QR payload.
export function TekronPass({ id }: { id: string }) {
  const [matrix, setMatrix] = useState<Uint8Array>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    setMatrix(undefined);

    apiClient('/v1/me/tickets/' + encodeURIComponent(id) + '/secret?format=qr', {
      signal: controller.signal,
      cache: 'no-store',
    })
      .then((res) => {
        if (controller.signal.aborted) return;
        const tok = typeof res?.token === 'string' ? res.token.trim() : '';
        if (!STATIC_TICKET_TOKEN_PATTERN.test(tok)) {
          throw Error('Pass unavailable');
        }
        setMatrix(toQR(tok, 1));
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setMatrix(undefined);
          setFailed(true);
        }
      });

    return () => {
      controller.abort();
    };
  }, [id, retry]);

  const size = Math.sqrt(matrix?.length ?? 0);
  return (
    <View style={{ alignSelf: 'center', padding: 20, backgroundColor: '#fff', borderRadius: 8 }}>
      {failed ? (
        <TouchableOpacity accessibilityRole="button" onPress={() => setRetry((r) => r + 1)}>
          <Text style={{ color: '#111', padding: 12 }}>Retry entry pass</Text>
        </TouchableOpacity>
      ) : !matrix ? (
        <Text style={{ color: '#111' }}>Loading entry pass…</Text>
      ) : (
        <View
          accessible
          accessibilityRole="image"
          accessibilityLabel="Tekron event entry pass QR"
          testID="tekron-qr"
        >
          {Array.from({ length: size }, (_, y) => {
            const runs = [];
            for (let x = 0; x < size; ) {
              const from = x;
              const dark = matrix[y * size + x++];
              while (x < size && matrix[y * size + x] === dark) x++;
              runs.push(
                <View
                  key={from}
                  style={{ height: 5, width: (x - from) * 5, backgroundColor: dark ? '#000' : '#fff' }}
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
      )}
    </View>
  );
}
