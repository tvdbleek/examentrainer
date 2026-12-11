'use client';

import React, { Suspense } from 'react';

import { PrintExamView } from '@/app/print/_components/PrintExamView';

export default function StaticPrintTestPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm">Printweergave laden...</div>}>
      <PrintExamView kind="test" />
    </Suspense>
  );
}
