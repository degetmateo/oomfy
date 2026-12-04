import React from 'react';
import { LegalDocumentLayout } from '../components/legal/LegalDocumentLayout.js';
import { TERMS_CONTENT } from '../data/termsContent.js';
import { useLegalDocument } from '../hooks/useLegalDocument.js';

export const TermsAndConditionsView: React.FC = () => {
  const doc = useLegalDocument('terms', TERMS_CONTENT);
  return (
    <LegalDocumentLayout
      docKey="terms"
      title={doc.title}
      updatedAt={doc.updatedAt}
      description={doc.description}
      canonicalPath="/terms"
      sections={doc.sections}
      alternateLink={{ to: '/privacy', label: 'Política de Privacidad' }}
    />
  );
};
