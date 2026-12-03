"use client";

import { X } from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import {
  searchClubMembers,
  type FriendCandidate,
} from "@/features/sessions";
import { logError } from "@/lib/log";

type SessionFriendPickerProps = {
  friendCandidates: FriendCandidate[];
  friendList: FriendCandidate[];
  isAlreadySignedUp: boolean;
  isPending: boolean;
  sessionId: string;
  onAddToFriendList: (friend: FriendCandidate) => Promise<void>;
  onChange: (friendIds: string[]) => void;
  onDropdownOpenChange: (isOpen: boolean) => void;
  onSave: (friendIds: string[]) => Promise<void>;
  selectedFriendIds: string[];
};

export function SessionFriendPicker({
  friendCandidates,
  friendList = [],
  isAlreadySignedUp,
  isPending,
  sessionId,
  onAddToFriendList,
  onChange,
  onDropdownOpenChange,
  onSave,
  selectedFriendIds,
}: SessionFriendPickerProps) {
  const [query, setQuery] = useState("");
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [addedFriends, setAddedFriends] = useState<FriendCandidate[]>([]);
  const [searchResults, setSearchResults] = useState<FriendCandidate[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [activeResultIndex, setActiveResultIndex] = useState(0);
  const [isAddingFriend, setIsAddingFriend] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [savedFriendIds, setSavedFriendIds] = useState(selectedFriendIds);
  const [failedFriendIds, setFailedFriendIds] = useState<string[] | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const searchId = useId();
  const searchRequestId = useRef(0);
  const normalizedQuery = query.trim();
  const knownFriends = new Map<string, FriendCandidate>();
  for (const friend of friendList) {
    knownFriends.set(friend.userId, friend);
  }
  for (const friend of friendCandidates) {
    const existing = knownFriends.get(friend.userId);
    knownFriends.set(friend.userId, {
      ...existing,
      ...friend,
      isSignedUp: friend.isSignedUp ?? existing?.isSignedUp,
    });
  }
  for (const friend of addedFriends) {
    const existing = knownFriends.get(friend.userId);
    knownFriends.set(friend.userId, {
      ...existing,
      ...friend,
      isSignedUp: friend.isSignedUp ?? existing?.isSignedUp,
    });
  }

  const baseFriends = [
    ...friendList,
    ...friendCandidates.filter(
      (candidate) =>
        !friendList.some((friend) => friend.userId === candidate.userId),
    ),
  ];

  const availableFriends = (
    normalizedQuery.length === 0 ? baseFriends : searchResults
  ).map((friend) => knownFriends.get(friend.userId) ?? friend);

  const selectedFriends = selectedFriendIds.flatMap((userId) => {
    const friend = knownFriends.get(userId);
    return friend ? [friend] : [];
  });
  const hasUnsavedChanges =
    selectedFriendIds.length !== savedFriendIds.length ||
    selectedFriendIds.some((friendId) => !savedFriendIds.includes(friendId));

  useEffect(() => {
    const requestId = searchRequestId.current;

    if (
      normalizedQuery.length < 1 ||
      normalizedQuery.length > 64
    ) {
      return;
    }

    const timeoutId = window.setTimeout(async () => {
      setIsSearching(true);
      setFeedback(null);
      try {
        const results = await searchClubMembers(normalizedQuery, sessionId);

        if (searchRequestId.current === requestId) {
          setSearchResults(results);
          setActiveResultIndex(0);
          if (results.length === 0) {
            setFeedback("No club members found.");
          }
        }
      } catch (error: unknown) {
        logError("Could not search club members.", {
          errorType: error instanceof Error ? error.name : "unknown",
        });
        if (searchRequestId.current === requestId) {
          setFeedback("Could not search club members. Please try again.");
        }
      } finally {
        if (searchRequestId.current === requestId) {
          setIsSearching(false);
        }
      }
    }, 250);

    return () => window.clearTimeout(timeoutId);
  }, [
    friendCandidates,
      normalizedQuery,
    selectedFriendIds.length,
    sessionId,
  ]);

  async function addSelectedFriend(friend: FriendCandidate) {
    if (isPending || isAddingFriend) {
      return;
    }
    if (selectedFriendIds.includes(friend.userId)) {
      setFeedback("This friend is already selected.");
      return;
    }

    const isInFriendList =
      friendList.some((item) => item.userId === friend.userId) ||
      addedFriends.some((item) => item.userId === friend.userId);
    setIsAddingFriend(true);
    setFeedback(null);
    try {
      if (!isInFriendList) {
        await onAddToFriendList(friend);
        setAddedFriends((currentFriends) => [
          ...currentFriends.filter(
            (currentFriend) => currentFriend.userId !== friend.userId,
          ),
          friend,
        ]);
      }
      onChange([...selectedFriendIds, friend.userId]);
      setQuery("");
      setSearchResults([]);
      setIsSearching(false);
      setIsSearchFocused(false);
      onDropdownOpenChange(false);
      setFeedback(`${friend.displayName} added to your friend list.`);
    } catch (error: unknown) {
      logError("Could not add this friend.", {
        errorType: error instanceof Error ? error.name : "unknown",
      });
      setFeedback("Could not add this friend. Please try again.");
    } finally {
      setIsAddingFriend(false);
    }
  }

  function handleSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      searchRequestId.current += 1;
      setQuery("");
      setSearchResults([]);
      setIsSearching(false);
      setFeedback(null);
      return;
    }
    if (availableFriends.length === 0) {
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveResultIndex((index) => (index + 1) % availableFriends.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveResultIndex(
        (index) => (index - 1 + availableFriends.length) % availableFriends.length,
      );
    } else if (event.key === "Enter") {
      event.preventDefault();
      const friend = availableFriends[activeResultIndex];
      if (friend) {
        void addSelectedFriend(friend);
      }
    }
  }

  function removeSelectedFriend(friendId: string) {
    onChange(selectedFriendIds.filter((selectedId) => selectedId !== friendId));
  }

  useEffect(() => {
    const friendIdsToSave = [...selectedFriendIds];
    const matchesFailedSelection =
      failedFriendIds !== null &&
      friendIdsToSave.length === failedFriendIds.length &&
      friendIdsToSave.every((friendId, index) => friendId === failedFriendIds[index]);

    if (
      !isAlreadySignedUp ||
      !hasUnsavedChanges ||
      isPending ||
      isSaving ||
      matchesFailedSelection
    ) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      setIsSaving(true);
      setFeedback("Saving friend choices…");
      void onSave(friendIdsToSave)
        .then(() => {
          setSavedFriendIds(friendIdsToSave);
          setFailedFriendIds(null);
          setFeedback("Friend choices saved.");
        })
        .catch((error: unknown) => {
          logError("Could not save friend choices.", {
            errorType: error instanceof Error ? error.name : "unknown",
          });
          setFailedFriendIds(friendIdsToSave);
          setFeedback("Could not save your friend choices. Change a choice to try again.");
        })
        .finally(() => setIsSaving(false));
    }, 300);

    return () => window.clearTimeout(timeoutId);
  }, [
    failedFriendIds,
    hasUnsavedChanges,
    isAlreadySignedUp,
    isPending,
    isSaving,
    onSave,
    selectedFriendIds,
  ]);

  return (
    <fieldset className="mt-4">
      <legend className="mb-2 text-sm font-medium">Play with friends</legend>
      <p className="text-xs font-medium text-muted-foreground">
        Selected friends ({selectedFriends.length})
      </p>
      {selectedFriends.length > 0 ? (
        <>
          <ul className="mt-1.5 flex flex-wrap gap-1.5">
            {selectedFriends.map((friend) => (
              <li
                className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-sm text-foreground"
                key={friend.userId}
              >
                <span className="flex items-center gap-1.5">
                  <span>
                    {friend.displayName}
                    <span className="ml-1 text-xs text-muted-foreground">
                      · {friend.studentId}
                    </span>
                  </span>
                  {friend.isSignedUp ? (
                    <span className="inline-flex items-center rounded-full bg-emerald-100 px-1.5 py-0.5 text-[0.65rem] font-semibold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                      Signed up
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-full bg-muted px-1.5 py-0.5 text-[0.65rem] font-medium text-muted-foreground">
                      Not signed up
                    </span>
                  )}
                </span>
                <button
                  aria-label={`Remove ${friend.displayName}`}
                  className="rounded-full p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  disabled={isPending}
                  onClick={() => removeSelectedFriend(friend.userId)}
                  type="button"
                >
                  <X aria-hidden="true" className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
          {selectedFriends.some((friend) => !friend.isSignedUp) && (
            <p className="mt-1.5 text-xs text-amber-800 dark:text-amber-300">
              Friends marked &ldquo;Not signed up&rdquo; must join this session before they can be placed on your court.
            </p>
          )}
        </>
      ) : (
        <p className="mt-1 text-xs text-muted-foreground">No friends selected.</p>
      )}
      <div
        className={`relative mt-2 grid min-w-0 gap-1 ${isSearchFocused ? "z-30" : ""}`}
        onBlur={(event) => {
          const searchContainer = event.currentTarget;
          window.setTimeout(() => {
            if (!searchContainer.contains(document.activeElement)) {
              setIsSearchFocused(false);
              onDropdownOpenChange(false);
            }
          }, 0);
        }}
      >
        <label className="text-xs font-medium" htmlFor={`${searchId}-input`}>
          Search by name or student ID
        </label>
        <input
          aria-activedescendant={
            availableFriends[activeResultIndex]
              ? `${searchId}-option-${activeResultIndex}`
              : undefined
          }
          aria-autocomplete="list"
          aria-controls={`${searchId}-results`}
          aria-expanded={isSearchFocused && availableFriends.length > 0}
          autoComplete="off"
          className="h-10 w-full min-w-0 rounded-md border-0 bg-background px-3 text-sm outline-none focus:border-0 focus:outline-none focus-visible:outline-none focus-visible:ring-0"
          disabled={isPending || isAddingFriend}
          id={`${searchId}-input`}
          maxLength={64}
          onFocus={() => {
            setIsSearchFocused(true);
            onDropdownOpenChange(true);
          }}
          onChange={(event) => {
            searchRequestId.current += 1;
            setQuery(event.target.value);
            setSearchResults([]);
            setActiveResultIndex(0);
            setIsSearching(false);
            setFeedback(null);
          }}
          onKeyDown={handleSearchKeyDown}
          placeholder="Name or ATU student ID"
          role="combobox"
          spellCheck={false}
          value={query}
        />
      {isSearchFocused && availableFriends.length > 0 && (
        <ul
          aria-label="Search results"
          className="absolute left-0 right-0 top-full z-30 mt-1 grid max-h-56 gap-1 overflow-y-auto rounded-lg border border-border bg-background p-1 shadow-lg"
          id={`${searchId}-results`}
          role="listbox"
        >
          {availableFriends.map((friend, index) => {
            const isSelected = selectedFriendIds.includes(friend.userId);

            return (
              <li
                aria-selected={index === activeResultIndex}
                id={`${searchId}-option-${index}`}
                key={friend.userId}
                role="option"
              >
                <button
                  className={`flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-2 text-left text-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${
                    index === activeResultIndex ? "bg-accent" : ""
                  }`}
                  disabled={
                    isPending ||
                    isAddingFriend ||
                    isSelected
                  }
                  onClick={() => void addSelectedFriend(friend)}
                  onMouseEnter={() => setActiveResultIndex(index)}
                  onPointerDown={(event) => event.preventDefault()}
                  type="button"
                >
                  <span className="min-w-0 truncate font-medium">
                    {friend.displayName}
                  </span>
                  <div className="flex shrink-0 items-center gap-2">
                    {friend.isSignedUp ? (
                      <span className="inline-flex items-center rounded-full bg-emerald-100 px-1.5 py-0.5 text-[0.65rem] font-semibold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                        Signed up
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-full bg-muted px-1.5 py-0.5 text-[0.65rem] font-medium text-muted-foreground">
                        Not signed up
                      </span>
                    )}
                    <span className="text-xs text-muted-foreground">
                      {isSelected ? "Selected" : friend.studentId}
                    </span>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      </div>
      {isSearching && (
        <p aria-live="polite" className="mt-2 text-xs text-muted-foreground">
          Searching…
        </p>
      )}
      {feedback && (
        <p aria-live="polite" className="mt-2 text-xs text-foreground">
          {feedback}
        </p>
      )}
    </fieldset>
  );
}
