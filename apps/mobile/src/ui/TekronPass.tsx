import React, { useEffect, useState } from 'react';
import { AppState, Text, TouchableOpacity, View } from 'react-native';
import { toQR } from 'toqr';
import { apiClient } from '../infrastructure/api';

// Keep rotating credentials out of the persisted query cache and never request
// the registration signing secret. The API supplies time until the next step.
export function TekronPass({ id }: { id: string }) {
  const [matrix, setMatrix] = useState<Uint8Array>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let request: AbortController | undefined;
    function stop() {
      clearTimeout(timer);
      request?.abort();
    }
    async function refresh() {
      stop();
      const controller = new AbortController();
      request = controller;
      const start = Date.now();
      setFailed(false);
      try {
        const res = await apiClient('/v1/me/tickets/' + encodeURIComponent(id) + '/secret?format=qr', {
          signal: controller.signal,
          cache: 'no-store',
        });
        if (controller.signal.aborted) return;
        if (
          typeof res?.token !== 'string' ||
          !res.token.startsWith(id + '.') ||
          !Number.isFinite(res.refreshInMs) ||
          res.refreshInMs < 1 ||
          res.refreshInMs > 30000
        ) {
          throw Error('Pass unavailable');
        }
        // Conservative deadline includes time spent waiting for the network.
        const remaining = res.refreshInMs - (Date.now() - start);
        if (remaining <= 0) {
          setMatrix(undefined);
          timer = setTimeout(refresh, 1000);
          return;
        }
        setMatrix(toQR(res.token, 0));
        timer = setTimeout(() => {
          setMatrix(undefined);
          void refresh();
        }, remaining);
      } catch {
        if (!controller.signal.aborted) {
          setMatrix(undefined);
          setFailed(true);
        }
      }
    }
    const subscription = AppState.addEventListener('change', (status) => {
      if (status === 'active') void refresh();
      else {
        stop();
        setMatrix(undefined);
      }
    });
    if (!AppState.currentState || AppState.currentState === 'active') void refresh();
    return () => {
      stop();
      subscription.remove();
    };
  }, [id, retry]);
  const size = Math.sqrt(matrix?.length ?? 0);
  return (
    <View style={{ alignSelf: 'center', padding: 20, backgroundColor: '#fff', borderRadius: 8 }}>
      {failed ? (
        <TouchableOpacity accessibilityRole="button" onPress={() => setRetry((r) => r + 1)}>
          <Text style={{ color: '#111', padding: 12 }}>Retry live pass</Text>
        </TouchableOpacity>
      ) : !matrix ? (
        <Text style={{ color: '#111' }}>Refreshing pass…</Text>
      ) : (
        <View
          accessible
          accessibilityRole="image"
          accessibilityLabel="Live Tekron QR pass"
          testID="tekron-qr"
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
