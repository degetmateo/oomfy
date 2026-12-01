export interface PollOption {
  id: string;
  text: string;
  votes_count: number;
}

export interface PublicationPoll {
  options: PollOption[];
  expires_at: string;
  duration_minutes: number;
  total_votes: number;
  is_expired?: boolean;
  viewer_voted_option_id?: string | null;
}

export interface CreatePollInput {
  options: string[];
  duration_minutes: number;
}

export interface VotePollInput {
  option_id: string;
}

export interface PollUpdateEvent {
  postId: string;
  poll: Omit<PublicationPoll, 'viewer_voted_option_id'>;
}
