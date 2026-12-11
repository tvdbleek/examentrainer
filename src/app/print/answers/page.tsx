'use client';

import React, { Suspense } from 'react';

import { PrintExamView } from '@/app/print/_components/PrintExamView';

export default function StaticPrintAnswersPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm">Printweergave laden...</div>}>
      <PrintExamView kind="answers" />
    </Suspense>
  );
}
