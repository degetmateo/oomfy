import { CreatePollInput, MediaWarning, Publication } from '@oomfy/shared';

export function buildPublicationFormData(params: {
  content: string;
  files: File[];
  gifs: string[];
  fileWarnings: (MediaWarning | null)[];
  gifWarnings: (MediaWarning | null)[];
  quotedPublication?: Publication | null;
  poll?: CreatePollInput | null;
}): FormData {
  const formData = new FormData();
  if (params.content) formData.append('content', params.content);
  params.files.forEach((img) => formData.append('images', img));
  if (params.fileWarnings.some(Boolean)) {
    formData.append('image_warnings', JSON.stringify(params.fileWarnings));
  }
  if (params.gifs.length > 0) {
    formData.append(
      'tenor',
      JSON.stringify(
        params.gifs.map((src, index) => ({
          src,
          index,
          ...(params.gifWarnings[index] ? { warning: params.gifWarnings[index] } : {}),
        }))
      )
    );
  }
  if (params.quotedPublication) {
    formData.append('target_id', params.quotedPublication.id);
    formData.append('type', 'quote');
  }
  if (params.poll) {
    formData.append('poll', JSON.stringify(params.poll));
  }
  return formData;
}
