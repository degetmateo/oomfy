import React from 'react';
import { useParams } from 'react-router-dom';
import { usePublicationDetailViewModel } from '../../../hooks/usePublicationDetailViewModel.js';
import { PublicationDetailBody } from '../../shared/PublicationDetailBody.js';
import { DesktopHeader } from '../layout/DesktopHeader.js';

const DesktopPublicationDetailContent: React.FC<{ id: string }> = ({ id }) => {
  const vm = usePublicationDetailViewModel(id);

  if (vm.isLoading && !vm.publication) {
    return <div className="p-8 text-center text-dark-muted font-mono">Cargando publicación...</div>;
  }
  if ((vm.error || !vm.publication) && !vm.isLoading) {
    return <div className="p-8 text-center text-red-400 font-mono">Publicación no encontrada.</div>;
  }
  if (!vm.publication) return null;

  return (
    <div className="font-mono">
      <DesktopHeader title="Publicación" onRefresh={() => vm.refetch()} isRefreshing={vm.isFetching} />
      <PublicationDetailBody id={id} vm={vm} />
    </div>
  );
};

export const DesktopPublicationDetailView: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  if (!id) return <div className="p-8 text-center text-red-400 font-mono">Publicación no encontrada.</div>;
  return <DesktopPublicationDetailContent key={id} id={id} />;
};
