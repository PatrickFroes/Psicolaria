'use client';

import { useRouter } from 'next/navigation';
import React, { useEffect } from 'react';
import { PatientDashboard } from '@/components/PatientDashboard';
import { PsychologistDashboard } from '@/components/PsychologistDashboard';
import { AdminDashboard } from '@/components/AdminDashboard';
import { useAuth } from '@/lib/auth-context';

export default function DashboardPage() {
  const { user, loading, refreshMe } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/login');
    }
  }, [loading, user, router]);

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f5f3ef] px-4">
        <div className="psi-card px-8 py-6 text-sm font-medium text-[#6b7b75]">
          Carregando seu espaço seguro na Psicolaria...
        </div>
      </div>
    );
  }

  if (user.role === 'PATIENT') {
    return <PatientDashboard user={user} onRefreshUser={refreshMe} />;
  }

  if (user.role === 'PSYCHOLOGIST') {
    return <PsychologistDashboard user={user} onRefreshUser={refreshMe} />;
  }

  return <AdminDashboard user={user} />;
}
