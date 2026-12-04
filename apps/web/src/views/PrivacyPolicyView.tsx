import React from 'react';
import { LegalDocumentLayout } from '../components/legal/LegalDocumentLayout.js';
import { PRIVACY_CONTENT } from '../data/privacyContent.js';
import { useLegalDocument } from '../hooks/useLegalDocument.js';

export const PrivacyPolicyView: React.FC = () => {
  const doc = useLegalDocument('privacy', PRIVACY_CONTENT);
  return (
    <LegalDocumentLayout
      docKey="privacy"
      title={doc.title}
      updatedAt={doc.updatedAt}
      description={doc.description}
      canonicalPath="/privacy"
      sections={doc.sections}
      alternateLink={{ to: '/terms', label: 'Términos y Condiciones' }}
    />
  );
};
