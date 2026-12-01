import React, { useId, useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { EMOJI_CATEGORIES, filterEmojiCategories } from '../../utils/emojiData.js';
import { EmojiPickerEmotesSection, useFilteredUserEmotes } from '../common/EmojiPickerEmotesSection.js';

interface Props {
  onSelectEmoji: (emoji: string) => void;
}

export const ChatAttachEmojiTab: React.FC<Props> = ({ onSelectEmoji }) => {
  const [activeCategory, setActiveCategory] = useState(EMOJI_CATEGORIES[0].id);
  const [searchQuery, setSearchQuery] = useState('');
  const searchId = useId();
  const matchingEmotes = useFilteredUserEmotes(searchQuery);

  const isSearching = searchQuery.trim().length > 0;
  const searchResults = useMemo(
    () => (isSearching ? filterEmojiCategories(searchQuery) : []),
    [isSearching, searchQuery]
  );

  const currentCat = EMOJI_CATEGORIES.find((c) => c.id === activeCategory) || EMOJI_CATEGORIES[0];
  const sections = isSearching ? searchResults : [{ id: currentCat.id, name: currentCat.name, items: currentCat.items }];
  const showEmotes = isSearching || activeCategory === EMOJI_CATEGORIES[0].id;
  const hasResults = (showEmotes && matchingEmotes.length > 0) || sections.some((s) => s.items.length > 0);

  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <label htmlFor={searchId} className="sr-only">Buscar emotes o emojis</label>
        <Search className="w-3.5 h-3.5 absolute left-2.5 top-3 text-dark-muted" aria-hidden="true" />
        <input
          id={searchId}
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Buscar emote o emoji..."
          className="w-full pl-8 pr-8 py-1.5 min-h-[38px] bg-dark-bg border border-dark-border text-base sm:text-xs text-white focus:outline-none focus:border-brand-500 font-sans"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            aria-label="Limpiar búsqueda"
            className="absolute right-2 top-2.5 text-dark-muted hover:text-white"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="flex items-center gap-1 overflow-x-auto pb-1 border-b border-dark-border">
        {EMOJI_CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => { setSearchQuery(''); setActiveCategory(cat.id); }}
            title={cat.name}
            aria-label={cat.name}
            className={`px-2 py-1 text-sm rounded flex-shrink-0 transition-colors ${
              !isSearching && activeCategory === cat.id
                ? 'bg-brand-500/20 text-brand-400 border border-brand-500/40'
                : 'text-dark-muted hover:text-white hover:bg-dark-bg'
            }`}
          >
            <span aria-hidden="true">{cat.icon}</span>
          </button>
        ))}
      </div>

      <div className="max-h-48 overflow-y-auto p-1 bg-dark-bg/60 rounded border border-dark-border/40">
        {showEmotes && <EmojiPickerEmotesSection emotes={matchingEmotes} onSelectEmote={onSelectEmoji} />}
        {sections.map((sec) => (
          <div key={sec.id} className="mb-2 last:mb-0">
            <div className="text-[10px] uppercase font-bold text-dark-muted px-1 py-0.5 tracking-wider">
              {sec.name}
            </div>
            <div className="grid grid-cols-6 gap-1">
              {sec.items.map((item) => (
                <button
                  key={`${sec.id}-${item.emoji}`}
                  type="button"
                  title={item.name}
                  aria-label={item.name}
                  onClick={() => onSelectEmoji(item.emoji)}
                  className="h-9 flex items-center justify-center text-xl hover:bg-dark-card rounded"
                >
                  {item.emoji}
                </button>
              ))}
            </div>
          </div>
        ))}
        {!hasResults && <div className="py-6 text-center text-xs text-dark-muted">No se encontraron emojis.</div>}
      </div>
    </div>
  );
};
