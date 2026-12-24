import React, { useRef, useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import * as WebBrowser from 'expo-web-browser';
import { useAppConfig } from '../hooks/use-app-config';
import { apiClient } from '../infrastructure/api';
import { useAuthStore } from '../store/auth';
import { useAppTheme } from '../store/theme-store';
import { TekronPass } from './TekronPass';
import { TekronProfileQR } from './TekronProfileQR';

interface Registration {
  id: string;
  eventId: string;
  eventTitle: string;
  startTime: string;
  locationName?: string | null;
  status: string;
  ticketCode?: string | null;
  checkedInAt?: string | null;
  teamName?: string | null;
  joinCode?: string | null;
}

interface FestEvent {
  id: string;
  title: string;
  start_time: string;
  location_name?: string;
  description?: string;
  registration_state: string;
  registration_type: string;
  is_paid: boolean;
  price_paise: number;
}

interface Certificate {
  id: string;
  event_title: string;
  kind: string;
  placement_label?: string;
  revoked_at?: string;
}

export function checkoutDestination(web?: string): string | null {
  if (!web || !/^https:\/\/[^/?#@\\\s]+\/?$/.test(web)) return null;
  try {
    const url = new URL(web);
    return url.hostname && url.origin === web.replace(/\/$/, '') ? url.origin + '/tekron/me' : null;
  } catch {
    return null;
  }
}

function schedule(iso: string) {
  return (
    new Date(iso).toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }) + ' IST'
  );
}

function Action({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  const { colors } = useAppTheme();
  return (
    <TouchableOpacity
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={{ paddingVertical: 13, minHeight: 48, opacity: disabled ? 0.55 : 1 }}
    >
      <Text style={{ color: colors.primary, fontWeight: '700' }}>{label}</Text>
    </TouchableOpacity>
  );
}

export function TekronRegistrations() {
  const { data: config } = useAppConfig();
  const user = useAuthStore((s) => (s.isLoggedIn ? s.userId : null));
  if (!user || config?.tekronMode !== true || config.festSlug !== 'tekron') return null;
  return <Participant key={user} user={user} payments={config.paymentsMode} />;
}

function Participant({ user, payments }: { user: string; payments: string }) {
  const { colors } = useAppTheme();
  const [expanded, setExpanded] = useState(false);
  const [browse, setBrowse] = useState(false);
  const [awards, setAwards] = useState(false);
  const [showProfileQR, setShowProfileQR] = useState(false);
  const [selected, setSelected] = useState<FestEvent>();
  const [joining, setJoining] = useState(false);
  const [team, setTeam] = useState('');
  const [name, setName] = useState('');
  const [nameEdited, setNameEdited] = useState(false);
  const [org, setOrg] = useState('');
  const [phone, setPhone] = useState('');
  const [yearOrRole, setYearOrRole] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [pass, setPass] = useState('');
  const [cancel, setCancel] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const query = useQuery<Registration[]>({
    queryKey: ['tekron', 'registrations', user],
    enabled: expanded,
    queryFn: async ({ signal }) => {
      const data = await apiClient('/v1/tekron/me/registrations', { signal });
      if (!Array.isArray(data?.registrations)) throw Error('Invalid registration response');
      return data.registrations;
    },
  });
  const events = useQuery<FestEvent[]>({
    queryKey: ['tekron', 'events', user],
    enabled: expanded && browse,
    queryFn: async ({ signal }) => {
      const data = await apiClient('/v1/fests/tekron/events', { signal });
      if (!Array.isArray(data?.events)) throw Error('Events unavailable');
      return data.events;
    },
  });
  const profile = useQuery<{
    completed: boolean;
    currentTermsVersion: number;
    profile: { terms_version: number; terms_accepted_at?: string | null; full_name?: string; public_token?: string | null };
  }>({
    queryKey: ['tekron', 'profile', user],
    enabled: expanded && (!!selected || showProfileQR),
    queryFn: ({ signal }) => apiClient('/v1/me/profile', { signal }),
  });
  const liveCapacity = useQuery<{
    seatsLeft?: number | null;
    teamsLeft?: number | null;
    participantsLeft?: number | null;
  }>({
    queryKey: ['tekron', 'event-live', selected?.id],
    enabled: expanded && !!selected,
    queryFn: ({ signal }) => apiClient('/v1/tekron/events/' + encodeURIComponent(selected!.id) + '/live', { signal }),
  });
  const achievements = useQuery<{ total: number; certificates: Certificate[] }>({
    queryKey: ['tekron', 'awards', user],
    enabled: expanded && awards,
    queryFn: async ({ signal }) => {
      const [points, certs] = await Promise.all([
        apiClient('/v1/me/points', { signal }),
        apiClient('/v1/me/certificates', { signal }),
      ]);
      return { total: points.totalPoints, certificates: certs.certificates ?? [] };
    },
  });
  const text = { color: colors.onSurface };
  const input = { ...text, borderColor: colors.primary, borderWidth: 1, borderRadius: 8, padding: 12 };
  const heading = { ...text, fontWeight: '700' as const };
  const dashboard = checkoutDestination(process.env.EXPO_PUBLIC_WEB_APP_URL);
  const isTeam = selected?.registration_type === 'TEAM';
  const ready =
    profile.data?.completed &&
    Boolean(profile.data.profile.terms_accepted_at) &&
    profile.data.profile.terms_version >= profile.data.currentTermsVersion;
  async function submit(action: () => Promise<string>) {
    if (locked.current || useAuthStore.getState().userId !== user) return;
    locked.current = true;
    setBusy(true);
    setMessage('');
    try {
      const result = await action();
      if (useAuthStore.getState().userId !== user) return;
      setMessage(result);
      setPass('');
      setCancel('');
      await query.refetch();
    } catch (error) {
      const e = error as { status?: number; message?: string };
      setMessage(
        e.status && e.status < 500 && e.message
          ? e.message
          : 'Connection interrupted. Refresh bookings before retrying.',
      );
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  async function saveProfile() {
    if (profile.data?.completed) {
      await apiClient('/v1/me/terms', {
        method: 'POST',
        body: JSON.stringify({ acceptTerms: true, version: profile.data.currentTermsVersion }),
      });
    } else {
      await apiClient('/v1/me/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: (nameEdited ? name : profile.data?.profile?.full_name || name).trim(),
          organisationName: org.trim(),
          phone: phone.trim(),
          yearOrRole: yearOrRole.trim() || null,
          acceptTerms: accepted,
        }),
      });
    }
    setAccepted(false);
    setName('');
    setNameEdited(false);
    setPhone('');
    setOrg('');
    setYearOrRole('');
    if (useAuthStore.getState().userId === user) await profile.refetch();
    return 'Profile saved. Confirm your event below.';
  }
  async function register(event: FestEvent) {
    const path = !isTeam ? 'register' : joining ? 'teams/join-by-code' : 'teams';
    const body = !isTeam ? {} : joining ? { joinCode: team.trim() } : { teamName: team.trim() };
    const data = await apiClient('/v1/tekron/events/' + encodeURIComponent(event.id) + '/' + path, {
      method: 'POST',
      body: JSON.stringify(body),
    });
    setSelected(undefined);
    setTeam('');
    setBrowse(false);
    if (data.status === 'WAITLISTED') return 'Added to the waitlist.';
    if (data.status === 'PENDING_PAYMENT')
      return 'Payment required. Complete checkout on the Tekron website before the hold expires.';
    return data.status === 'REGISTERED'
      ? 'Registration confirmed.'
      : 'Refresh your bookings to check the status.';
  }
  return (
    <View
      style={{
        backgroundColor: colors.surfaceContainerLow,
        paddingHorizontal: 16,
        borderRadius: 12,
        marginBottom: 12,
      }}
    >
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        disabled={busy}
        onPress={() => {
          setExpanded(!expanded);
          setPass('');
          setCancel('');
        }}
        style={{ paddingVertical: 16 }}
      >
        <Text style={{ color: colors.primary, fontWeight: '700' }}>My Tekron registrations</Text>
      </TouchableOpacity>
      {expanded && (
        <View style={{ paddingBottom: 12, gap: 10 }}>
          {!!message && (
            <Text accessibilityLiveRegion="polite" style={text}>
              {message}
            </Text>
          )}
          {query.isError || query.isPaused ? (
            <Action label="Retry registrations" onPress={() => void query.refetch()} />
          ) : query.isFetching || !query.data ? (
            <Text style={text}>Checking registrations…</Text>
          ) : (
            <>
              {query.data.length === 0 && <Text style={text}>No Tekron registrations yet.</Text>}
              {query.data.map((row) => (
                <View
                  key={row.id}
                  style={{ gap: 4, borderTopWidth: 1, borderColor: colors.primary, paddingTop: 10 }}
                >
                  <Text style={heading}>{row.eventTitle}</Text>
                  <Text style={text}>
                    {schedule(row.startTime)}
                    {row.locationName ? ' · ' + row.locationName : ''}
                  </Text>
                  <Text style={text}>{row.checkedInAt ? 'Checked in' : row.status.replace(/_/g, ' ')}</Text>
                  {!!row.teamName && (
                    <Text selectable style={text}>
                      {row.teamName}
                      {row.joinCode ? ' · ' + row.joinCode : ''}
                    </Text>
                  )}
                  {row.status === 'REGISTERED' && row.ticketCode && (
                    <Text selectable style={text}>
                      Ticket {row.ticketCode}
                    </Text>
                  )}
                  {row.status === 'REGISTERED' && !row.checkedInAt && (
                    <>
                      <Action
                        label={pass === row.id ? 'Hide entry pass' : 'Show entry pass'}
                        onPress={() => setPass(pass === row.id ? '' : row.id)}
                      />
                      {pass === row.id && <TekronPass id={row.id} />}
                    </>
                  )}
                  {row.status === 'PENDING_PAYMENT' &&
                    (dashboard ? (
                      <Action
                        label="Continue checkout on web"
                        disabled={busy}
                        onPress={() =>
                          void submit(async () => {
                            await WebBrowser.openBrowserAsync(dashboard);
                            return 'Check your booking status after payment.';
                          })
                        }
                      />
                    ) : (
                      <Text style={text}>
                        Sign in to the Tekron website with the same account to finish payment.
                      </Text>
                    ))}
                  {!row.checkedInAt &&
                    ['REGISTERED', 'PENDING_PAYMENT', 'WAITLISTED'].includes(row.status) &&
                    (cancel !== row.id ? (
                      <Action label="Cancel booking" disabled={busy} onPress={() => setCancel(row.id)} />
                    ) : (
                      <View>
                        <Text style={text}>
                          Release this booking? Refund eligibility depends on the event cutoff.
                        </Text>
                        <Action label="Keep booking" disabled={busy} onPress={() => setCancel('')} />
                        <Action
                          label="Confirm cancellation"
                          disabled={busy}
                          onPress={() =>
                            void submit(async () => {
                              const result = await apiClient(
                                '/v1/tekron/registrations/' + encodeURIComponent(row.id),
                                { method: 'DELETE' },
                              );
                              return result.refundQueued ? 'Cancelled. Refund queued.' : 'Booking cancelled.';
                            })
                          }
                        />
                      </View>
                    ))}
                </View>
              ))}
              <Action label="Refresh bookings" disabled={busy} onPress={() => void query.refetch()} />
              <Action
                label={browse ? 'Close events' : 'Browse Tekron events'}
                disabled={busy}
                onPress={() => {
                  setBrowse(!browse);
                  setSelected(undefined);
                  setAccepted(false);
                  setMessage('');
                }}
              />
            </>
          )}
          {browse &&
            !selected &&
            (events.isError || events.isPaused ? (
              <Action label="Retry events" onPress={() => void events.refetch()} />
            ) : !events.data ? (
              <Text style={text}>Loading events…</Text>
            ) : !events.data.length ? (
              <Text style={text}>No events published yet.</Text>
            ) : (
              events.data.map((event) => (
                <Action
                  key={event.id}
                  label={event.title + ' · ' + schedule(event.start_time)}
                  onPress={() => {
                    setSelected(event);
                    setTeam('');
                    setJoining(false);
                    setMessage('');
                  }}
                />
              ))
            ))}
          {selected && (
            <View style={{ gap: 10 }}>
              <Text style={heading}>{selected.title}</Text>
              <Text style={text}>
                {schedule(selected.start_time)} · {selected.location_name || 'Venue pending'}
              </Text>
              {!!selected.description && <Text style={text}>{selected.description}</Text>}
              <Text style={text}>
                {selected.registration_type} · {selected.is_paid ? '₹' + selected.price_paise / 100 : 'Free'}{' '}
                · {selected.registration_state}
              </Text>
              {liveCapacity.data && (
                <Text style={text}>
                  {isTeam
                    ? `Teams left: ${liveCapacity.data.teamsLeft ?? liveCapacity.data.seatsLeft ?? 'Open'} · Participants left: ${liveCapacity.data.participantsLeft ?? 'Open'}`
                    : `Seats left: ${liveCapacity.data.seatsLeft ?? 'Open'}`}
                </Text>
              )}
              {selected.registration_state !== 'OPEN' ||
              (selected.is_paid && payments !== 'live' && payments !== 'test') ? (
                <Text style={text}>Registration unavailable.</Text>
              ) : profile.isError || profile.isPaused ? (
                <Action label="Retry profile" onPress={() => void profile.refetch()} />
              ) : !profile.data || profile.isFetching ? (
                <Text style={text}>Checking profile…</Text>
              ) : !ready ? (
                <>
                  {!profile.data.completed && (
                    <>
                      <TextInput
                        style={input}
                        placeholder="Full name"
                        accessibilityLabel="Full name"
                        value={nameEdited ? name : (profile.data.profile?.full_name ?? name)}
                        onChangeText={(v) => {
                          setNameEdited(true);
                          setName(v);
                        }}
                      />
                      <TextInput
                        style={input}
                        placeholder="Organisation (Optional)"
                        accessibilityLabel="Organisation (Optional)"
                        value={org}
                        onChangeText={setOrg}
                      />
                      <TextInput
                        style={input}
                        placeholder="Phone (Optional)"
                        accessibilityLabel="Phone (Optional)"
                        keyboardType="phone-pad"
                        value={phone}
                        onChangeText={setPhone}
                      />
                      <TextInput
                        style={input}
                        placeholder="Year / Role (Optional)"
                        accessibilityLabel="Year / Role (Optional)"
                        value={yearOrRole}
                        onChangeText={setYearOrRole}
                      />
                    </>
                  )}
                  <TouchableOpacity
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: accepted }}
                    onPress={() => setAccepted(!accepted)}
                  >
                    <Text style={text}>
                      {accepted ? '☑' : '☐'} I accept the Tekron Participant Terms and Code of Conduct (v
                      {profile.data.currentTermsVersion}).
                    </Text>
                  </TouchableOpacity>
                  <Action
                    label="Save profile"
                    disabled={
                      !accepted ||
                      busy ||
                      (!profile.data.completed && (() => {
                        const effective = (nameEdited ? name : (profile.data.profile?.full_name ?? name)).trim();
                        return effective.length < 2 || effective.length > 80;
                      })())
                    }
                    onPress={() => void submit(saveProfile)}
                  />
                </>
              ) : (
                <>
                  {isTeam && (
                    <>
                      <Action
                        label={joining ? 'Create a new team' : 'Join an existing team'}
                        disabled={busy}
                        onPress={() => {
                          setJoining(!joining);
                          setTeam('');
                        }}
                      />
                      <TextInput
                        style={input}
                        accessibilityLabel={joining ? 'Join code' : 'Team name'}
                        placeholder={joining ? 'Join code' : 'Team name'}
                        value={team}
                        onChangeText={setTeam}
                      />
                    </>
                  )}
                  {selected.is_paid && (
                    <Text style={text}>
                      Finish payment on the Tekron website with the same account. Confirmation may start a
                      timed hold.
                    </Text>
                  )}
                  <Action
                    label={
                      !isTeam
                        ? 'Confirm registration'
                        : joining
                          ? 'Confirm team join'
                          : 'Confirm team creation'
                    }
                    disabled={busy || !query.data || query.isError || (isTeam && !team.trim())}
                    onPress={() => void submit(() => register(selected))}
                  />
                </>
              )}
              <Action
                label="Back to events"
                disabled={busy}
                onPress={() => {
                  setSelected(undefined);
                  setAccepted(false);
                }}
              />
            </View>
          )}
          <Action
            label={showProfileQR ? 'Hide profile QR' : 'My profile QR'}
            onPress={() => setShowProfileQR(!showProfileQR)}
          />
          {showProfileQR &&
            (profile.isError || profile.isPaused ? (
              <Action label="Retry profile QR" onPress={() => void profile.refetch()} />
            ) : !profile.data || profile.isFetching ? (
              <Text style={text}>Loading profile QR…</Text>
            ) : !profile.data.completed ? (
              <Text style={text}>Complete your Tekron profile to get your permanent QR.</Text>
            ) : (
              <TekronProfileQR publicToken={profile.data.profile?.public_token} />
            ))}
          <Action
            label={awards ? 'Hide achievements' : 'Points and certificates'}
            onPress={() => setAwards(!awards)}
          />
          {awards &&
            (achievements.isError || achievements.isPaused ? (
              <Action label="Retry achievements" onPress={() => void achievements.refetch()} />
            ) : !achievements.data ? (
              <Text style={text}>Loading achievements…</Text>
            ) : (
              <View style={{ gap: 6 }}>
                <Text style={heading}>{achievements.data.total} points</Text>
                {achievements.data.certificates.map((c) => (
                  <Text key={c.id} style={text}>
                    {c.event_title} · {c.placement_label || c.kind}
                    {c.revoked_at ? ' · Revoked' : ''}
                  </Text>
                ))}
                {!achievements.data.certificates.length && (
                  <Text style={text}>No certificates issued yet.</Text>
                )}
              </View>
            ))}
        </View>
      )}
    </View>
  );
}
