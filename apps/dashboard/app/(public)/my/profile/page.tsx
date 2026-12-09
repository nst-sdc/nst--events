'use client';

import React from 'react';
import { StudentAppShell } from '../../../../components/layout/StudentAppShell';
import { ClubAdminProvider } from '../../../../components/layout/ClubAdminProvider';
import { StudentProfileView } from '../../../../components/student/StudentProfileView';

export default function MyProfilePage() {
  return (
    <ClubAdminProvider>
      <StudentAppShell>
        <StudentProfileView loginReturnTo="/my/profile" />
      </StudentAppShell>
    </ClubAdminProvider>
  );
}
