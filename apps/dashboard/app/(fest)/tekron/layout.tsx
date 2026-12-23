import React from 'react';
import { TekronParticipantShell } from '../../../components/tekron/shell/TekronParticipantShell';

export default function TekronLayout({ children }: { children: React.ReactNode }) {
  return <TekronParticipantShell>{children}</TekronParticipantShell>;
}
