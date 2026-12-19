import React from 'react';
import { useParams } from 'react-router-dom';
import { PullToRefresh } from '../../../components/common/PullToRefresh.js';
import { usePublicationDetailViewModel } from '../../../hooks/usePublicationDetailViewModel.js';
import { PublicationDetailBody } from '../../shared/PublicationDetailBody.js';
import { MobileHeader } from '../layout/MobileHeader.js';

const MobilePublicationDetailContent: React.FC<{ id: string }> = ({ id }) => {
  const vm = usePublicationDetailViewModel(id);

  if (vm.isLoading && !vm.publication) {
    return <div className="p-8 text-center text-dark-muted font-mono">Cargando publicación...</div>;
  }
  if ((vm.error || !vm.publication) && !vm.isLoading) {
    return <div className="p-8 text-center text-red-400 font-mono">Publicación no encontrada.</div>;
  }
  if (!vm.publication) return null;

  return (
    <PullToRefresh onRefresh={() => vm.refetch()}>
      <div className="font-mono">
        <MobileHeader
          title="Publicación"
          onRefresh={() => vm.refetch()}
          isRefreshing={vm.isFetching}
          hideRefreshOnMobile
        />
        <PublicationDetailBody id={id} vm={vm} />
      </div>
    </PullToRefresh>
  );
};

export const MobilePublicationDetailView: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  if (!id) return <div className="p-8 text-center text-red-400 font-mono">Publicación no encontrada.</div>;
  return <MobilePublicationDetailContent key={id} id={id} />;
};
