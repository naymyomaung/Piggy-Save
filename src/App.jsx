import { useEffect, useMemo, useRef, useState } from "react";
import AnnualGoalPage from "./AnnualGoalPage.jsx";
import BadgesPage from "./BadgesPage.jsx";
import { BADGE_COUNT, getBadgeProgress } from "./badgeData.js";
import HomeDashboard from "./HomeDashboard.jsx";
import {
  deleteAnnualGoal,
  isAnnualGoalRecord,
  loadAnnualGoal,
  saveAnnualGoal,
} from "./annualGoalStorage.js";

const STORAGE_KEY = "little-by-little-savings-v1";
const BADGE_CLAIMS_STORAGE_KEY = "piggy-save-claimed-badges-v1";
const BACKUP_FORMAT = "piggy-save-backup";
const BACKUP_VERSION = 1;
const MAX_BACKUP_FILE_SIZE = 10 * 1024 * 1024;
const DAY_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const TEMP_TEST_MODE_KEY = "piggy-save-temporary-test-mode";
const TEMP_MONTH_OFFSET_KEY = "piggy-save-temporary-month-offset";

function readClaimedBadgeIds() {
  try {
    const stored = window.localStorage.getItem(BADGE_CLAIMS_STORAGE_KEY);
    if (stored === null) return { value: [], error: "" };

    const parsed = JSON.parse(stored);
    if (
      !Array.isArray(parsed) ||
      parsed.some(
        (id) => !Number.isInteger(id) || id < 0 || id >= BADGE_COUNT,
      )
    ) {
      throw new Error("Saved badge claims are invalid.");
    }

    return { value: [...new Set(parsed)], error: "" };
  } catch (error) {
    console.error("Could not read claimed badges from local storage.", error);
    return {
      value: [],
      error: "Saved badge claims could not be loaded. Try reloading this page.",
    };
  }
}

const challenges = [
  {
    id: "50k",
    goal: 50_000,
    sourceAmounts: [
      1000, 1000, 2000, 2000, 2000, 2000, 3000, 3000, 3000, 1000,
      2000, 2000, 3000, 2000, 3000, 1000, 2000, 3000, 2000, 3000,
      2000, 2000, 3000, 1000, 2000, 3000, 2000, 3000, 2000, 2000,
    ],
  },
  {
    id: "100k",
    goal: 100_000,
    sourceAmounts: [
      3000, 2000, 4000, 5000, 3000, 2000, 4000, 3000, 5000, 2000,
      4000, 3000, 2000, 5000, 4000, 3000, 2000, 4000, 3000, 5000,
      2000, 4000, 3000, 2000, 5000, 4000, 3000, 2000, 4000, 3000,
    ],
  },
  {
    id: "300k",
    goal: 300_000,
    sourceAmounts: [
      3000, 4000, 8000, 8000, 10000, 6000, 12000, 8000, 11000, 10000,
      13000, 8000, 11000, 14000, 10000, 8000, 11000, 13000, 10000, 14000,
      11000, 8000, 13000, 10000, 11000, 14000, 8000, 9000, 11000, 13000,
    ],
  },
  {
    id: "500k",
    goal: 500_000,
    sourceAmounts: [
      13000, 8000, 15000, 18000, 23000, 13000, 21000, 11000, 18000, 23000,
      15000, 21000, 13000, 15000, 25000, 12000, 10000, 18000, 20000, 12000,
      25000, 8000, 15000, 18000, 12000, 25000, 15000, 18000, 25000, 15000,
    ],
  },
];

const initialProgress = {
  selectedChallenge: "50k",
  completedDays: {},
  completedAt: {},
  customChallenges: [],
};

function normalizeChallengeTitle(title) {
  const normalizedTitle =
    typeof title === "string" ? title.trim().slice(0, 40) : "";
  return normalizedTitle || "Custom Challenge";
}

function isValidCustomChallenge(challenge) {
  return (
    challenge &&
    typeof challenge.id === "string" &&
    challenge.id.startsWith("custom-") &&
    Number.isSafeInteger(challenge.goal) &&
    challenge.goal >= 3000 &&
    challenge.goal <= 1_000_000_000 &&
    challenge.goal % 100 === 0 &&
    Array.isArray(challenge.dailyAmounts) &&
    challenge.dailyAmounts.length === 30 &&
    challenge.dailyAmounts.every(
      (amount) => Number.isSafeInteger(amount) && amount >= 100 && amount % 100 === 0,
    ) &&
    challenge.dailyAmounts.reduce((sum, amount) => sum + amount, 0) ===
      challenge.goal
  );
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function normalizeBackupProgress(snapshot) {
  if (
    !isPlainObject(snapshot) ||
    !Array.isArray(snapshot.customChallenges) ||
    !isPlainObject(snapshot.completedDays) ||
    !isPlainObject(snapshot.completedAt)
  ) {
    throw new Error("Backup challenge progress is missing or invalid.");
  }

  const customChallenges = snapshot.customChallenges;
  const customIds = customChallenges.map((item) =>
    isPlainObject(item) ? item.id : null,
  );
  if (
    !customChallenges.every(
      (item) =>
        isValidCustomChallenge(item) &&
        typeof item.title === "string" &&
        item.title.trim().length > 0 &&
        item.title.length <= 40,
    ) ||
    new Set(customIds).size !== customIds.length
  ) {
    throw new Error("Backup contains invalid custom challenges.");
  }

  const allChallenges = [...challenges, ...customChallenges];
  const challengeIds = new Set(allChallenges.map(({ id }) => id));
  if (!challengeIds.has(snapshot.selectedChallenge)) {
    throw new Error("Backup does not contain its selected challenge.");
  }

  for (const [id, days] of Object.entries(snapshot.completedDays)) {
    if (
      !challengeIds.has(id) ||
      !Array.isArray(days) ||
      days.some((day) => !Number.isInteger(day) || day < 1 || day > 30)
    ) {
      throw new Error("Backup contains invalid completed-day data.");
    }
  }

  for (const [id, completionTimes] of Object.entries(snapshot.completedAt)) {
    if (!challengeIds.has(id) || !isPlainObject(completionTimes)) {
      throw new Error("Backup contains invalid completion-time data.");
    }
    for (const [day, timestamp] of Object.entries(completionTimes)) {
      if (
        !/^(?:[1-9]|1\d|2\d|30)$/.test(day) ||
        !Number.isFinite(timestamp) ||
        timestamp <= 0
      ) {
        throw new Error("Backup contains invalid completion-time data.");
      }
    }
  }

  const completedDays = Object.fromEntries(
    allChallenges.map(({ id }) => [
      id,
      [...new Set(snapshot.completedDays[id] ?? [])].sort(
        (first, second) => first - second,
      ),
    ]),
  );
  const now = Date.now();
  const completedAt = Object.fromEntries(
    allChallenges.map(({ id }) => {
      const savedTimes = snapshot.completedAt[id] ?? {};
      return [
        id,
        Object.fromEntries(
          (completedDays[id] ?? []).map((day) => {
            const timestamp = savedTimes[day];
            return [
              day,
              Number.isFinite(timestamp) &&
              timestamp > 0 &&
              timestamp <= now
                ? timestamp
                : now - DAY_COOLDOWN_MS,
            ];
          }),
        ),
      ];
    }),
  );

  return {
    selectedChallenge: snapshot.selectedChallenge,
    completedDays,
    completedAt,
    customChallenges,
  };
}

function prepareBackupProgress(progress) {
  const allChallenges = [...challenges, ...progress.customChallenges];
  return {
    selectedChallenge: progress.selectedChallenge,
    completedDays: Object.fromEntries(
      allChallenges.map(({ id }) => [id, progress.completedDays[id] ?? []]),
    ),
    completedAt: Object.fromEntries(
      allChallenges.map(({ id }) => [id, progress.completedAt[id] ?? {}]),
    ),
    customChallenges: progress.customChallenges,
  };
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("The goal image could not be added to the backup."));
      }
    };
    reader.onerror = () =>
      reject(reader.error ?? new Error("The goal image could not be read."));
    reader.readAsDataURL(blob);
  });
}

function decodeBackupImage(dataUrl) {
  const match =
    typeof dataUrl === "string" &&
    /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/i.exec(
      dataUrl,
    );
  if (!match) {
    throw new Error("Backup goal image is not a supported image.");
  }

  let binary;
  try {
    binary = atob(match[2]);
  } catch {
    throw new Error("Backup goal image data is corrupted.");
  }
  if (binary.length > 5 * 1024 * 1024) {
    throw new Error("Backup goal image is larger than 5 MB.");
  }

  const bytes = Uint8Array.from(binary, (character) =>
    character.charCodeAt(0),
  );
  return new Blob([bytes], { type: match[1] });
}

function parseBackupDocument(document) {
  if (
    !isPlainObject(document) ||
    document.format !== BACKUP_FORMAT ||
    document.version !== BACKUP_VERSION ||
    !isPlainObject(document.data)
  ) {
    throw new Error("This is not a supported Piggy Save backup file.");
  }

  const { progress, claimedBadgeIds, annualGoal: savedGoal } = document.data;
  const normalizedProgress = normalizeBackupProgress(progress);
  if (
    !Array.isArray(claimedBadgeIds) ||
    claimedBadgeIds.some(
      (id) => !Number.isInteger(id) || id < 0 || id >= BADGE_COUNT,
    )
  ) {
    throw new Error("Backup contains invalid claimed-badge data.");
  }

  let annualGoal = null;
  if (savedGoal !== null) {
    if (!isPlainObject(savedGoal)) {
      throw new Error("Backup contains invalid monthly-goal data.");
    }
    annualGoal = {
      ...savedGoal,
      image:
        savedGoal.image === null ? null : decodeBackupImage(savedGoal.image),
    };
    if (!isAnnualGoalRecord(annualGoal)) {
      throw new Error("Backup contains invalid monthly-goal data.");
    }
  }

  return {
    progress: normalizedProgress,
    claimedBadgeIds: [...new Set(claimedBadgeIds)].sort(
      (first, second) => first - second,
    ),
    annualGoal,
  };
}

function readProgress() {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (!saved) return { value: initialProgress, error: "" };

    const parsed = JSON.parse(saved);
    const customChallenges = Array.isArray(parsed.customChallenges)
      ? parsed.customChallenges
          .filter(isValidCustomChallenge)
          .map((challenge) => ({
            ...challenge,
            title: normalizeChallengeTitle(challenge.title),
            ...(challenge.goal % 1000 === 0 &&
            challenge.dailyAmounts.some((amount) => amount % 1000 !== 0)
              ? { dailyAmounts: makeRandomDailyAmounts(challenge.goal) }
              : {}),
          }))
      : [];
    const allChallenges = [...challenges, ...customChallenges];
    const selectedChallenge = allChallenges.some(
      (challenge) => challenge.id === parsed.selectedChallenge,
    )
      ? parsed.selectedChallenge
      : initialProgress.selectedChallenge;

    const completedDays =
      parsed.completedDays && typeof parsed.completedDays === "object"
        ? Object.fromEntries(
            allChallenges.map(({ id }) => [
              id,
              Array.isArray(parsed.completedDays[id])
                ? [
                    ...new Set(
                      parsed.completedDays[id].filter(
                        (day) =>
                          Number.isInteger(day) && day >= 1 && day <= 30,
                      ),
                    ),
                  ].sort((first, second) => first - second)
                : [],
            ]),
          )
        : {};
    const storedCompletionTimes =
      parsed.completedAt &&
      typeof parsed.completedAt === "object" &&
      !Array.isArray(parsed.completedAt)
        ? parsed.completedAt
        : {};
    const now = Date.now();
    const completedAt = Object.fromEntries(
      allChallenges.map(({ id }) => {
        const savedTimes =
          storedCompletionTimes[id] &&
          typeof storedCompletionTimes[id] === "object" &&
          !Array.isArray(storedCompletionTimes[id])
            ? storedCompletionTimes[id]
            : {};

        return [
          id,
          Object.fromEntries(
            (completedDays[id] ?? []).map((day) => {
              const timestamp = savedTimes[day];
              return [
                day,
                Number.isFinite(timestamp) &&
                timestamp > 0 &&
                timestamp <= now
                  ? timestamp
                  : now - DAY_COOLDOWN_MS,
              ];
            }),
          ),
        ];
      }),
    );
    return {
      value: {
        selectedChallenge,
        completedDays,
        completedAt,
        customChallenges,
      },
      error: "",
    };
  } catch (error) {
    console.error("Could not read savings progress from local storage.", error);
    return {
      value: initialProgress,
      error: "We couldn't read saved progress from this browser.",
    };
  }
}

function formatKs(amount) {
  return new Intl.NumberFormat("en-US").format(amount);
}

function formatCompactKs(amount) {
  return `${new Intl.NumberFormat("en-US").format(amount)} Ks`;
}

function formatCountdown(milliseconds) {
  const totalSeconds = Math.ceil(milliseconds / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return [hours, minutes, seconds]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
}

function makeDailyAmounts(sourceAmounts, goal) {
  const sourceTotal = sourceAmounts.reduce((sum, amount) => sum + amount, 0);
  const amounts = sourceAmounts.map((amount) =>
    Math.max(100, Math.round((amount * goal) / sourceTotal / 100) * 100),
  );
  let difference = goal - amounts.reduce((sum, amount) => sum + amount, 0);
  let index = 0;

  while (difference !== 0) {
    const adjustment = difference > 0 ? 100 : -100;
    if (amounts[index] + adjustment > 0) {
      amounts[index] += adjustment;
      difference -= adjustment;
    }
    index = (index + 1) % amounts.length;
  }

  return amounts;
}

function makeRandomDailyAmounts(goal) {
  const units = goal / 1000;
  const extraUnits = units - 30;
  const weights = Array.from({ length: 30 }, () => 0.25 + Math.random() * 1.5);
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  const allocations = weights.map((weight) => (extraUnits * weight) / totalWeight);
  const amounts = allocations.map(
    (allocation) => (Math.floor(allocation) + 1) * 1000,
  );
  let remainder = extraUnits - allocations.reduce(
    (sum, allocation) => sum + Math.floor(allocation),
    0,
  );

  for (let index = amounts.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [amounts[index], amounts[swapIndex]] = [
      amounts[swapIndex],
      amounts[index],
    ];
  }

  while (remainder > 0) {
    const index = Math.floor(Math.random() * amounts.length);
    amounts[index] += 1000;
    remainder -= 1;
  }

  return amounts;
}

function PiggyIcon({ className = "" }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      viewBox="0 0 32 32"
    >
      <path
        d="M25.4 12.1c-1.6-2.6-4.6-4.2-8.3-4.2-4.5 0-8.3 2.4-9.6 6.1H5.8a2 2 0 0 0-2 2v2.1a2 2 0 0 0 2 2h1.7c.8 1.6 2.1 2.8 3.9 3.6v3.1h4.2v-2.2h4.3v2.2h4.2v-4.2c1.6-1.3 2.5-3.1 2.5-5.3v-1.4l2.2-2.2v-3.7h-3.4Z"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.7"
      />
      <path
        d="m9.2 11.1 1.5-3.4 4.1 1.3M21.5 13.9h.1M16.4 6.6v1.5"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.7"
      />
      <circle cx="21.5" cy="13.9" r="1" fill="currentColor" />
    </svg>
  );
}

function App() {
  const [storedSnapshot] = useState(readProgress);
  const [badgeClaimSnapshot] = useState(readClaimedBadgeIds);
  const [progress, setProgress] = useState(storedSnapshot.value);
  const [claimedBadgeIds, setClaimedBadgeIds] = useState(
    badgeClaimSnapshot.value,
  );
  const [badgeClaimError, setBadgeClaimError] = useState(
    badgeClaimSnapshot.error,
  );
  const [annualGoal, setAnnualGoal] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  const [storageError, setStorageError] = useState(storedSnapshot.error);
  const [downloadError, setDownloadError] = useState("");
  const [hasHydrated, setHasHydrated] = useState(false);
  const [isDashboardPage, setIsDashboardPage] = useState(true);
  const [isAboutPage, setIsAboutPage] = useState(false);
  const [isAnnualGoalPage, setIsAnnualGoalPage] = useState(false);
  const [isBadgesPage, setIsBadgesPage] = useState(false);
  const [isCustomModalOpen, setIsCustomModalOpen] = useState(false);
  const [isChallengeMenuOpen, setIsChallengeMenuOpen] = useState(false);
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const [isBreakdownOpen, setIsBreakdownOpen] = useState(false);
  const [isNewlyCreated, setIsNewlyCreated] = useState(false);
  const [challengeToDelete, setChallengeToDelete] = useState(null);
  const [challengeToStart, setChallengeToStart] = useState(null);
  const challengeMenuRef = useRef(null);
  const mobileNavToggleRef = useRef(null);
  const [customTitleInput, setCustomTitleInput] = useState("");
  const [customTitleError, setCustomTitleError] = useState("");
  const [customGoalInput, setCustomGoalInput] = useState("");
  const [customGoalError, setCustomGoalError] = useState("");
  const [backupStatus, setBackupStatus] = useState("");
  const [backupError, setBackupError] = useState("");
  const [isExportingBackup, setIsExportingBackup] = useState(false);
  const [isImportingBackup, setIsImportingBackup] = useState(false);
  const [pendingBackup, setPendingBackup] = useState(null);
  const backupFileInputRef = useRef(null);
  const annualGoalLoadTokenRef = useRef(0);
  const [isTemporaryTestMode, setIsTemporaryTestMode] = useState(
    () => window.sessionStorage.getItem(TEMP_TEST_MODE_KEY) === "true",
  );
  const [temporaryMonthOffset, setTemporaryMonthOffset] = useState(() => {
    const savedOffset = Number(
      window.sessionStorage.getItem(TEMP_MONTH_OFFSET_KEY) ?? "0",
    );
    return Number.isInteger(savedOffset) && savedOffset >= 0 && savedOffset <= 11
      ? savedOffset
      : 0;
  });

  const allChallenges = [...challenges, ...progress.customChallenges];
  const challenge =
    allChallenges.find(({ id }) => id === progress.selectedChallenge) ??
    challenges[0];
  const dailyAmounts = useMemo(
    () =>
      challenge.dailyAmounts ??
      makeDailyAmounts(challenge.sourceAmounts, challenge.goal),
    [challenge],
  );
  const completedDays = progress.completedDays[challenge.id] ?? [];
  const annualSavedAmount = annualGoal
    ? annualGoal.monthlyAmounts.reduce((sum, amount) => sum + amount, 0)
    : 0;
  const annualMonthsWithSavings = annualGoal
    ? annualGoal.monthlyAmounts.filter((amount) => amount > 0).length
    : 0;
  const badgeProgress = useMemo(
    () =>
      getBadgeProgress(
        annualGoal?.target ?? null,
        annualSavedAmount,
        completedDays.length,
        annualMonthsWithSavings,
      ),
    [
      annualGoal,
      annualMonthsWithSavings,
      annualSavedAmount,
      completedDays.length,
    ],
  );
  const badgesReadyToClaim = badgeProgress.filter(
    ({ index, unlocked }) => unlocked && !claimedBadgeIds.includes(index),
  ).length;
  const savedAmount = completedDays.reduce(
    (sum, day) => sum + dailyAmounts[day - 1],
    0,
  );
  const percentComplete = Math.min(
    100,
    Math.round((savedAmount / challenge.goal) * 100),
  );
  const isCustomChallenge = challenge.id.startsWith("custom-");
  const nextDay =
    Array.from({ length: 30 }, (_, index) => index + 1).find(
      (day) => !completedDays.includes(day),
    ) ?? null;
  const completionTimes = progress.completedAt[challenge.id] ?? {};
  const latestCompletionTime = Math.max(
    0,
    ...Object.values(completionTimes).filter(Number.isFinite),
  );
  const nextUnlockAt =
    nextDay !== null && completedDays.length > 0
      ? latestCompletionTime + DAY_COOLDOWN_MS
      : 0;
  const isNextDayUnlocked =
    nextDay !== null &&
    (isTemporaryTestMode || !nextUnlockAt || now >= nextUnlockAt);
  const timeUntilUnlock = nextUnlockAt
    ? Math.max(0, nextUnlockAt - now)
    : 0;

  useEffect(() => {
    setHasHydrated(true);
  }, []);

  useEffect(() => {
    let isCurrent = true;
    const requestToken = ++annualGoalLoadTokenRef.current;

    loadAnnualGoal()
      .then((savedGoal) => {
        if (isCurrent && annualGoalLoadTokenRef.current === requestToken) {
          setAnnualGoal(savedGoal);
        }
      })
      .catch((error) => {
        console.error("Could not load the goal for badge navigation.", error);
      });

    return () => {
      isCurrent = false;
    };
  }, []);

  useEffect(() => {
    if (!isChallengeMenuOpen && !isMobileNavOpen) return;

    function closeOnOutsideClick(event) {
      if (
        isChallengeMenuOpen &&
        !challengeMenuRef.current?.contains(event.target)
      ) {
        setIsChallengeMenuOpen(false);
      }
    }

    function closeOnEscape(event) {
      if (event.key === "Escape") {
        if (isChallengeMenuOpen) {
          setIsChallengeMenuOpen(false);
          challengeMenuRef.current?.querySelector("button")?.focus();
        }
        if (isMobileNavOpen) {
          setIsMobileNavOpen(false);
          mobileNavToggleRef.current?.focus();
        }
      }
    }

    function closeOnScroll() {
      if (isChallengeMenuOpen) setIsChallengeMenuOpen(false);
    }

    document.addEventListener("click", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    window.addEventListener("scroll", closeOnScroll, { passive: true });
    return () => {
      document.removeEventListener("click", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("scroll", closeOnScroll);
    };
  }, [isChallengeMenuOpen, isMobileNavOpen]);

  useEffect(() => {
    if (
      isTemporaryTestMode ||
      !nextDay ||
      !nextUnlockAt ||
      nextUnlockAt <= Date.now()
    ) return;

    const intervalId = window.setInterval(() => {
      const currentTime = Date.now();
      setNow(currentTime);
      if (currentTime >= nextUnlockAt) {
        window.clearInterval(intervalId);
      }
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, [isTemporaryTestMode, nextDay, nextUnlockAt]);

  useEffect(() => {
    if (!hasHydrated) return;

    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
      setStorageError("");
    } catch (error) {
      console.error("Could not save savings progress to local storage.", error);
      setStorageError("Progress couldn't be saved. Check your browser storage.");
    }
  }, [hasHydrated, progress]);

  function handleClaimBadge(index) {
    if (badgeClaimError || claimedBadgeIds.includes(index)) return false;

    const nextClaimedBadgeIds = [...claimedBadgeIds, index].sort(
      (first, second) => first - second,
    );
    try {
      window.localStorage.setItem(
        BADGE_CLAIMS_STORAGE_KEY,
        JSON.stringify(nextClaimedBadgeIds),
      );
    } catch (error) {
      console.error("Could not save claimed badges to local storage.", error);
      setBadgeClaimError(
        "Your badge could not be claimed. Check browser storage and try again.",
      );
      return false;
    }

    setClaimedBadgeIds(nextClaimedBadgeIds);
    setBadgeClaimError("");
    return true;
  }

  function retryBadgeClaimLoad() {
    const snapshot = readClaimedBadgeIds();
    setClaimedBadgeIds(snapshot.value);
    setBadgeClaimError(snapshot.error);
  }

  function handleAnnualGoalChange(nextGoal) {
    setAnnualGoal(nextGoal);
  }

  function toggleTemporaryTestMode() {
    setIsTemporaryTestMode((current) => {
      const next = !current;
      if (next) {
        window.sessionStorage.setItem(TEMP_TEST_MODE_KEY, "true");
      } else {
        window.sessionStorage.removeItem(TEMP_TEST_MODE_KEY);
      }
      setNow(Date.now());
      return next;
    });
  }

  function advanceTemporaryMonth() {
    setTemporaryMonthOffset((current) => {
      const next = Math.min(11, current + 1);
      window.sessionStorage.setItem(TEMP_MONTH_OFFSET_KEY, String(next));
      return next;
    });
  }

  function resetTemporaryMonth() {
    setTemporaryMonthOffset(0);
    window.sessionStorage.removeItem(TEMP_MONTH_OFFSET_KEY);
  }

  function removeTemporaryTestMode() {
    setIsTemporaryTestMode(false);
    setTemporaryMonthOffset(0);
    window.sessionStorage.removeItem(TEMP_TEST_MODE_KEY);
    window.sessionStorage.removeItem(TEMP_MONTH_OFFSET_KEY);
  }

  async function exportAllData() {
    setBackupError("");
    setBackupStatus("");
    setIsExportingBackup(true);

    try {
      const savedGoal = await loadAnnualGoal();
      const annualGoalBackup = savedGoal
        ? {
            ...savedGoal,
            image: savedGoal.image
              ? await blobToDataUrl(savedGoal.image)
              : null,
          }
        : null;
      const backup = {
        format: BACKUP_FORMAT,
        version: BACKUP_VERSION,
        exportedAt: new Date().toISOString(),
        data: {
          progress: normalizeBackupProgress(prepareBackupProgress(progress)),
          claimedBadgeIds,
          annualGoal: annualGoalBackup,
        },
      };
      const file = new Blob([JSON.stringify(backup, null, 2)], {
        type: "application/json",
      });
      const downloadUrl = window.URL.createObjectURL(file);
      try {
        const link = window.document.createElement("a");
        link.href = downloadUrl;
        link.download = `piggy-save-backup-${new Date().toISOString().slice(0, 10)}.json`;
        window.document.body.append(link);
        try {
          link.click();
        } finally {
          link.remove();
        }
      } finally {
        window.setTimeout(() => window.URL.revokeObjectURL(downloadUrl), 1000);
      }
      setBackupStatus("Your Piggy Save backup has been downloaded.");
    } catch (error) {
      console.error("Could not export Piggy Save data.", error);
      setBackupError(
        error instanceof Error
          ? error.message
          : "The backup could not be exported. Please try again.",
      );
    } finally {
      setIsExportingBackup(false);
    }
  }

  async function handleBackupFileChange(event) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;

    setBackupError("");
    setBackupStatus("");
    setPendingBackup(null);
    if (file.size > MAX_BACKUP_FILE_SIZE) {
      setBackupError("Choose a backup file smaller than 10 MB.");
      return;
    }

    try {
      const backup = JSON.parse(await file.text());
      setPendingBackup({
        ...parseBackupDocument(backup),
        fileName: file.name,
      });
    } catch (error) {
      console.error("Could not read the Piggy Save backup file.", error);
      setBackupError(
        error instanceof Error
          ? error.message
          : "The backup file could not be read.",
      );
    }
  }

  async function importBackup() {
    if (!pendingBackup || isImportingBackup) return;

    setBackupError("");
    setBackupStatus("");
    setIsImportingBackup(true);
    try {
      const previousProgress = window.localStorage.getItem(STORAGE_KEY);
      const previousClaims = window.localStorage.getItem(
        BADGE_CLAIMS_STORAGE_KEY,
      );

      try {
        window.localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify(pendingBackup.progress),
        );
        window.localStorage.setItem(
          BADGE_CLAIMS_STORAGE_KEY,
          JSON.stringify(pendingBackup.claimedBadgeIds),
        );
        if (pendingBackup.annualGoal) {
          await saveAnnualGoal(pendingBackup.annualGoal);
        } else {
          await deleteAnnualGoal();
        }
      } catch (error) {
        const rollbackErrors = [];
        for (const [key, value] of [
          [STORAGE_KEY, previousProgress],
          [BADGE_CLAIMS_STORAGE_KEY, previousClaims],
        ]) {
          try {
            if (value === null) {
              window.localStorage.removeItem(key);
            } else {
              window.localStorage.setItem(key, value);
            }
          } catch (rollbackError) {
            rollbackErrors.push(rollbackError);
          }
        }
        if (rollbackErrors.length > 0) {
          console.error("Could not restore all data after a failed import.", {
            error,
            rollbackErrors,
          });
          throw new Error(
            "Import failed and the previous browser data could not be fully restored. Reload the page and check your storage.",
          );
        }
        throw error;
      }

      annualGoalLoadTokenRef.current += 1;
      setProgress(pendingBackup.progress);
      setClaimedBadgeIds(pendingBackup.claimedBadgeIds);
      setAnnualGoal(pendingBackup.annualGoal);
      setBadgeClaimError("");
      setStorageError("");
      setPendingBackup(null);
      setBackupStatus("Backup imported successfully on this device.");
    } catch (error) {
      console.error("Could not import Piggy Save data.", error);
      setBackupError(
        error instanceof Error
          ? error.message
          : "The backup could not be imported. Please try again.",
      );
    } finally {
      setIsImportingBackup(false);
    }
  }

  function chooseChallenge(id) {
    const selectedChallenge = allChallenges.find(
      (option) => option.id === id,
    );
    if (!selectedChallenge) return;

    setIsChallengeMenuOpen(false);
    setIsMobileNavOpen(false);
    setIsBreakdownOpen(false);
    setIsNewlyCreated(false);
    if (selectedChallenge.id === challenge.id) {
      setIsDashboardPage(false);
      setIsAboutPage(false);
      setIsAnnualGoalPage(false);
      setIsBadgesPage(false);
      setChallengeToStart(null);
      window.scrollTo(0, 0);
      return;
    }
    setChallengeToStart(selectedChallenge);
  }

  function startSelectedChallenge() {
    if (!challengeToStart) return;

    const selectedChallenge = challengeToStart;
    const isNewCustomChallenge =
      selectedChallenge.id.startsWith("custom-") &&
      !progress.customChallenges.some(({ id }) => id === selectedChallenge.id);
    setProgress((current) => {
      const isAlreadySaved = current.customChallenges.some(
        ({ id }) => id === selectedChallenge.id,
      );
      return {
        ...current,
        selectedChallenge: selectedChallenge.id,
        customChallenges:
          isNewCustomChallenge && !isAlreadySaved
            ? [...current.customChallenges, selectedChallenge]
            : current.customChallenges,
        completedDays: {
          ...current.completedDays,
          [challenge.id]: [],
          ...(isNewCustomChallenge ? { [selectedChallenge.id]: [] } : {}),
        },
        completedAt: {
          ...current.completedAt,
          [challenge.id]: {},
          ...(isNewCustomChallenge ? { [selectedChallenge.id]: {} } : {}),
        },
      };
    });
    setChallengeToStart(null);
    setIsDashboardPage(false);
    setIsAboutPage(false);
    setIsAnnualGoalPage(false);
    setIsBadgesPage(false);
    setIsChallengeMenuOpen(false);
    setIsMobileNavOpen(false);
    setIsBreakdownOpen(isNewCustomChallenge);
    setIsNewlyCreated(isNewCustomChallenge);
    window.scrollTo(0, 0);
  }

  function createCustomChallenge(event) {
    event.preventDefault();
    const title = normalizeChallengeTitle(customTitleInput);
    if (!customTitleInput.trim()) {
      setCustomTitleError("Enter a title for your challenge.");
      return;
    }

    const goal = Number(customGoalInput);
    if (
      !Number.isSafeInteger(goal) ||
      goal < 30_000 ||
      goal > 1_000_000_000 ||
      goal % 1000 !== 0
    ) {
      setCustomGoalError(
        "Enter an amount from 30,000 to 1,000,000,000 Ks in steps of 1,000.",
      );
      return;
    }

    const newChallenge = {
      id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      title,
      goal,
      dailyAmounts: makeRandomDailyAmounts(goal),
    };

    setIsCustomModalOpen(false);
    setIsChallengeMenuOpen(false);
    setIsMobileNavOpen(false);
    setCustomTitleInput("");
    setCustomTitleError("");
    setCustomGoalInput("");
    setCustomGoalError("");
    setIsNewlyCreated(true);
    setIsBreakdownOpen(false);
    setChallengeToStart(newChallenge);
  }

  function openCustomModal() {
    setCustomTitleInput("");
    setCustomTitleError("");
    setCustomGoalInput("");
    setCustomGoalError("");
    setIsChallengeMenuOpen(false);
    setIsMobileNavOpen(false);
    setIsCustomModalOpen(true);
  }

  function deleteCustomChallenge() {
    if (!challengeToDelete) return;

    setProgress((current) => {
      const completedDays = Object.fromEntries(
        Object.entries(current.completedDays).filter(
          ([id]) => id !== challengeToDelete.id,
        ),
      );
      return {
        ...current,
        selectedChallenge:
          current.selectedChallenge === challengeToDelete.id
            ? challenges[0].id
            : current.selectedChallenge,
        customChallenges: current.customChallenges.filter(
          ({ id }) => id !== challengeToDelete.id,
        ),
        completedDays,
      };
    });
    setChallengeToDelete(null);
  }

  function completeDay(day) {
    if (!isNextDayUnlocked || day !== nextDay) return;

    setProgress((current) => {
      const currentDays = current.completedDays[challenge.id] ?? [];
      if (currentDays.includes(day)) return current;

      return {
        ...current,
        completedDays: {
          ...current.completedDays,
          [challenge.id]: [...currentDays, day].sort(
            (first, second) => first - second,
          ),
        },
        completedAt: {
          ...current.completedAt,
          [challenge.id]: {
            ...current.completedAt[challenge.id],
            [day]: Date.now(),
          },
        },
      };
    });
  }

  function resetChallenge() {
    setProgress((current) => ({
      ...current,
      completedDays: {
        ...current.completedDays,
        [challenge.id]: [],
      },
      completedAt: {
        ...current.completedAt,
        [challenge.id]: {},
      },
    }));
  }

  function downloadProgressPng() {
    const canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height = 1520;
    const context = canvas.getContext("2d");

    if (!context) {
      setDownloadError("PNG export is unavailable in this browser.");
      return;
    }

    const drawRoundedRect = (x, y, width, height, radius) => {
      context.beginPath();
      context.roundRect(x, y, width, height, radius);
    };

    try {
      const background = context.createLinearGradient(0, 0, 1200, 1520);
      background.addColorStop(0, "#fff7fa");
      background.addColorStop(1, "#fce4ed");
      context.fillStyle = background;
      context.fillRect(0, 0, canvas.width, canvas.height);

      context.fillStyle = "rgba(255, 255, 255, 0.42)";
      context.beginPath();
      context.arc(92, 250, 190, 0, Math.PI * 2);
      context.fill();
      context.beginPath();
      context.arc(1110, 1360, 220, 0, Math.PI * 2);
      context.fill();

      context.textAlign = "center";
      context.fillStyle = "#a44d6e";
      context.font = '800 18px "DM Sans", sans-serif';
      context.fillText("PIGGY SAVE · LITTLE BY LITTLE", 600, 66);

      const title = isCustomChallenge
        ? challenge.title
        : `${formatKs(challenge.goal)} Ks`;
      context.fillStyle = "#873554";
      context.font =
        '800 54px "Noto Sans Myanmar", "Myanmar Text", "Manrope", sans-serif';
      context.fillText(title, 600, 142, 1060);
      context.fillStyle = "#765a67";
      context.font = '600 19px "DM Sans", sans-serif';
      context.fillText(
        isCustomChallenge
          ? `${formatCompactKs(challenge.goal)} · 30-DAY SAVINGS CHALLENGE`
          : "30-DAY PIGGY SAVING CHALLENGE",
        600,
        185,
      );

      drawRoundedRect(72, 222, 1056, 174, 24);
      context.fillStyle = "rgba(255, 255, 255, 0.88)";
      context.fill();
      context.strokeStyle = "rgba(189, 102, 135, 0.16)";
      context.lineWidth = 2;
      context.stroke();

      context.textAlign = "left";
      context.fillStyle = "#873554";
      context.font = '700 17px "DM Sans", sans-serif';
      context.fillText("YOUR CURRENT PROGRESS", 108, 260);
      context.fillStyle = "#765a67";
      context.font = '600 17px "DM Sans", sans-serif';
      context.fillText(
        `${completedDays.length} OF 30 DAYS COMPLETE`,
        108,
        292,
      );
      context.textAlign = "right";
      context.fillStyle = "#a44d6e";
      context.font = '800 25px "Manrope", sans-serif';
      context.fillText(`${percentComplete}%`, 1092, 280);

      drawRoundedRect(108, 310, 984, 18, 9);
      context.fillStyle = "#f5dbe5";
      context.fill();
      if (percentComplete > 0) {
        drawRoundedRect(
          108,
          310,
          Math.max(18, (984 * percentComplete) / 100),
          18,
          9,
        );
        context.fillStyle = "#bd6687";
        context.fill();
      }

      context.textAlign = "left";
      context.fillStyle = "#873554";
      context.font = '700 18px "DM Sans", sans-serif';
      context.fillText(`${formatCompactKs(savedAmount)} saved`, 108, 367);
      context.textAlign = "right";
      context.fillStyle = "#806d76";
      context.font = '500 16px "DM Sans", sans-serif';
      context.fillText(`of ${formatCompactKs(challenge.goal)}`, 1092, 367);

      context.textAlign = "left";
      context.fillStyle = "#873554";
      context.font = '800 19px "DM Sans", sans-serif';
      context.fillText("FEED YOUR PIGGY EVERY DAY!", 72, 445);
      context.fillStyle = "#806d76";
      context.font = '500 15px "DM Sans", sans-serif';
      context.fillText("One unlocked day at a time · next day opens after 24 hours", 72, 474);

      const gridTop = 500;
      const cardWidth = 198;
      const cardHeight = 140;
      const gapX = 16;
      const gapY = 16;

      dailyAmounts.forEach((amount, index) => {
        const day = index + 1;
        const column = index % 5;
        const row = Math.floor(index / 5);
        const x = 72 + column * (cardWidth + gapX);
        const y = gridTop + row * (cardHeight + gapY);
        const isComplete = completedDays.includes(day);
        const isAvailable = day === nextDay && isNextDayUnlocked;
        const isWaiting = day === nextDay && !isNextDayUnlocked;
        const statusText = isComplete
          ? "Saved"
          : isAvailable
            ? "Ready to save"
            : isWaiting
              ? `Unlocks in ${formatCountdown(timeUntilUnlock)}`
              : "Locked";

        drawRoundedRect(x, y, cardWidth, cardHeight, 20);
        context.fillStyle = isComplete
          ? "#fff0f5"
          : isAvailable
            ? "#ffffff"
            : "rgba(255, 255, 255, 0.72)";
        context.fill();
        context.strokeStyle = isAvailable
          ? "#bd6687"
          : "rgba(189, 102, 135, 0.2)";
        context.lineWidth = isAvailable ? 3 : 1.5;
        context.stroke();

        context.textAlign = "center";
        context.fillStyle = "#8d6475";
        context.font = '700 14px "DM Sans", sans-serif';
        context.fillText(`DAY ${day}`, x + cardWidth / 2, y + 34);
        context.fillStyle = "#35212b";
        context.font = '800 27px "Manrope", sans-serif';
        context.fillText(formatKs(amount), x + cardWidth / 2, y + 73);
        context.fillStyle = "#806d76";
        context.font = '500 13px "DM Sans", sans-serif';
        context.fillText("Ks", x + cardWidth / 2, y + 95);
        context.fillStyle = isComplete
          ? "#a44d6e"
          : isAvailable
            ? "#9b4767"
            : isWaiting
              ? "#a8783e"
              : "#a0979b";
        context.font = '600 12px "DM Sans", sans-serif';
        context.fillText(statusText, x + cardWidth / 2, y + 122, cardWidth - 14);
      });

      context.textAlign = "center";
      context.fillStyle = "#967383";
      context.font = '500 14px "DM Sans", sans-serif';
      context.fillText(
        "Your savings progress · Piggy Save",
        600,
        canvas.height - 30,
      );

      const fileNameBase = (isCustomChallenge ? challenge.title : `${challenge.goal} Ks`)
        .replace(/[^a-z0-9]+/gi, "-")
        .replace(/^-|-$/g, "")
        .toLowerCase() || "challenge";
      canvas.toBlob((blob) => {
        if (!blob) {
          setDownloadError("The PNG could not be created. Please try again.");
          return;
        }

        const downloadUrl = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = downloadUrl;
        link.download = `piggy-save-${fileNameBase}-progress.png`;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
        setDownloadError("");
      }, "image/png");
    } catch (error) {
      console.error("Could not create challenge progress PNG.", error);
      setDownloadError("The PNG could not be created. Please try again.");
    }
  }

  return (
    <main className="relative min-h-screen overflow-x-clip px-4 py-8 text-rose-950 sm:px-7 sm:py-12">
      <div aria-hidden="true" className="background-orb orb-one" />
      <div aria-hidden="true" className="background-orb orb-two" />
      <div aria-hidden="true" className="background-orb orb-three" />

      <div className="relative mx-auto max-w-6xl">
        <div className="challenge-sticky-header">
          <nav
            aria-label="Main navigation"
            className="challenge-navbar"
            data-mobile-open={isMobileNavOpen}
          >
            <a aria-label="Piggy Save home" className="brand-lockup" href="/">
              <span className="brand-icon">
                <PiggyIcon className="h-6 w-6" />
              </span>
              <span>
                <strong>Piggy Save</strong>
                <small>little by little</small>
              </span>
            </a>
            <button
              aria-controls="main-navigation-links"
              aria-expanded={isMobileNavOpen}
              aria-label={isMobileNavOpen ? "Close navigation" : "Open navigation"}
              className="mobile-nav-toggle"
              onClick={() => {
                setIsMobileNavOpen((isOpen) => !isOpen);
                setIsChallengeMenuOpen(false);
              }}
              ref={mobileNavToggleRef}
              type="button"
            >
              <span aria-hidden="true" className="mobile-nav-icon">
                <span />
                <span />
                <span />
              </span>
            </button>
            <div className="challenge-nav-links" id="main-navigation-links">
              <button
                aria-current={isDashboardPage ? "page" : undefined}
                className={`challenge-nav-link ${isDashboardPage ? "challenge-nav-link-active" : ""}`}
                onClick={() => {
                  setIsDashboardPage(true);
                  setIsAboutPage(false);
                  setIsAnnualGoalPage(false);
                  setIsBadgesPage(false);
                  setIsChallengeMenuOpen(false);
                  setIsMobileNavOpen(false);
                  window.scrollTo(0, 0);
                }}
                type="button"
              >
                Home
              </button>
              <div
                className={`challenge-picker ${isChallengeMenuOpen ? "challenge-picker-open" : ""}`}
                onPointerLeave={(event) => {
                  if (event.pointerType === "mouse") {
                    setIsChallengeMenuOpen(false);
                  }
                }}
                ref={challengeMenuRef}
              >
                <button
                  aria-controls="challenge-picker-options"
                  aria-expanded={isChallengeMenuOpen}
                  className={`challenge-nav-link challenge-picker-trigger ${!isDashboardPage && !isAboutPage && !isAnnualGoalPage && !isBadgesPage ? "challenge-nav-link-active" : ""}`}
                  onClick={() =>
                    setIsChallengeMenuOpen((isOpen) => !isOpen)
                  }
                  type="button"
                >
                  30-day challenges
                  <span
                    aria-hidden="true"
                    className="challenge-picker-chevron"
                  />
                </button>
                {isChallengeMenuOpen && (
                  <div
                    aria-label="Choose a savings challenge"
                    className="challenge-picker-menu"
                    id="challenge-picker-options"
                    role="group"
                  >
                    <span className="challenge-picker-heading">
                      Preset challenges
                    </span>
                    {challenges.map((option) => {
                      const isSelected =
                        !isDashboardPage &&
                        !isAboutPage &&
                        !isAnnualGoalPage &&
                        !isBadgesPage &&
                        option.id === challenge.id;
                      return (
                        <button
                          aria-pressed={isSelected}
                          className={`challenge-picker-option ${isSelected ? "challenge-picker-option-active" : ""}`}
                          key={option.id}
                          onClick={() => chooseChallenge(option.id)}
                          type="button"
                        >
                          <span>{formatKs(option.goal / 1000)}k</span>
                          <span>{formatCompactKs(option.goal)}</span>
                        </button>
                      );
                    })}
                    {progress.customChallenges.length > 0 && (
                      <>
                        <span className="challenge-picker-heading">
                          Custom challenges
                        </span>
                        {progress.customChallenges.map((option) => {
                          const isSelected =
                            !isDashboardPage &&
                            !isAboutPage &&
                            !isAnnualGoalPage &&
                            !isBadgesPage &&
                            option.id === challenge.id;
                          return (
                            <div
                              className="challenge-picker-custom"
                              key={option.id}
                            >
                              <button
                                aria-pressed={isSelected}
                                className={`challenge-picker-option ${isSelected ? "challenge-picker-option-active" : ""}`}
                                onClick={() => chooseChallenge(option.id)}
                                type="button"
                              >
                                <span>{option.title}</span>
                                <span>{formatCompactKs(option.goal)}</span>
                              </button>
                              <button
                                aria-label={`Delete ${option.title} challenge, ${formatCompactKs(option.goal)}`}
                                className="challenge-delete-button"
                                onClick={() => {
                                  setChallengeToDelete(option);
                                  setIsChallengeMenuOpen(false);
                                }}
                                title="Delete custom challenge"
                                type="button"
                              >
                                ×
                              </button>
                            </div>
                          );
                        })}
                      </>
                    )}
                    <button
                      className="challenge-picker-create"
                      onClick={openCustomModal}
                      type="button"
                    >
                      <span aria-hidden="true">+</span> New custom
                    </button>
                  </div>
                )}
              </div>
              <button
                aria-current={isAnnualGoalPage ? "page" : undefined}
                className={`challenge-nav-link ${isAnnualGoalPage ? "challenge-nav-link-active" : ""}`}
                onClick={() => {
                  setIsDashboardPage(false);
                  setIsAboutPage(false);
                  setIsAnnualGoalPage(true);
                  setIsBadgesPage(false);
                  setIsChallengeMenuOpen(false);
                  setIsMobileNavOpen(false);
                  window.scrollTo(0, 0);
                }}
                type="button"
              >
                Monthly Goal
              </button>
              <button
                aria-current={isBadgesPage ? "page" : undefined}
                className={`challenge-nav-link ${isBadgesPage ? "challenge-nav-link-active" : ""}`}
                onClick={() => {
                  setIsDashboardPage(false);
                  setIsAboutPage(false);
                  setIsAnnualGoalPage(false);
                  setIsBadgesPage(true);
                  setIsChallengeMenuOpen(false);
                  setIsMobileNavOpen(false);
                  window.scrollTo(0, 0);
                }}
                type="button"
              >
                Badges
                {badgesReadyToClaim > 0 && (
                  <span
                    aria-label={`${badgesReadyToClaim} badge${badgesReadyToClaim === 1 ? "" : "s"} ready to claim`}
                    aria-live="polite"
                    className="badge-nav-count"
                  >
                    {badgesReadyToClaim}
                  </span>
                )}
              </button>
              <button
                aria-current={isAboutPage ? "page" : undefined}
                className={`challenge-nav-link ${isAboutPage ? "challenge-nav-link-active" : ""}`}
                onClick={() => {
                  setIsDashboardPage(false);
                  setIsAboutPage(true);
                  setIsAnnualGoalPage(false);
                  setIsBadgesPage(false);
                  setIsChallengeMenuOpen(false);
                  setIsMobileNavOpen(false);
                  window.scrollTo(0, 0);
                }}
                type="button"
              >
                About
              </button>
            </div>
          </nav>
        </div>

        {isDashboardPage ? (
          <HomeDashboard
            badgeClaimError={badgeClaimError}
            claimedBadgeIds={claimedBadgeIds}
            challengeGoal={challenge.goal}
            challengeName={
              isCustomChallenge
                ? challenge.title
                : `${formatCompactKs(challenge.goal)} challenge`
            }
            challengeSavedAmount={savedAmount}
            completedDayCount={completedDays.length}
            onOpenBadges={() => {
              setIsDashboardPage(false);
              setIsAboutPage(false);
              setIsAnnualGoalPage(false);
              setIsBadgesPage(true);
              window.scrollTo(0, 0);
            }}
            onOpenChallenge={() => {
              setIsDashboardPage(false);
              window.scrollTo(0, 0);
            }}
            onOpenGoal={() => {
              setIsDashboardPage(false);
              setIsAboutPage(false);
              setIsAnnualGoalPage(true);
              setIsBadgesPage(false);
              window.scrollTo(0, 0);
            }}
          />
        ) : isAboutPage ? (
          <section
            aria-labelledby="about-title"
            className="about-page animate-fade-up"
          >
            <header className="about-heading">
              <span className="about-kicker">About Piggy Save</span>
              <h1 id="about-title">
                2027 မှာ ငွေစုတဲ့ အလေ့အကျင့်လေးဖြစ်အောင် ကြိုးစားကြည့်ပါ။
                <svg
                  aria-hidden="true"
                  className="about-heading-piggy"
                  viewBox="0 0 96 96"
                >
                  <defs>
                    <linearGradient
                      id="piggy-face"
                      x1="23"
                      x2="72"
                      y1="20"
                      y2="82"
                      gradientUnits="userSpaceOnUse"
                    >
                      <stop stopColor="#fff0f5" />
                      <stop offset="1" stopColor="#f7b8ce" />
                    </linearGradient>
                    <linearGradient
                      id="piggy-ear"
                      x1="20"
                      x2="76"
                      y1="16"
                      y2="43"
                      gradientUnits="userSpaceOnUse"
                    >
                      <stop stopColor="#ffdce8" />
                      <stop offset="1" stopColor="#ec91b2" />
                    </linearGradient>
                  </defs>
                  <path
                    d="m27 40-10-21c-1-3 2-5 5-3l22 14c-7 1-13 5-17 10Zm42 0 10-21c1-3-2-5-5-3L52 30c7 1 13 5 17 10Z"
                    fill="url(#piggy-ear)"
                    stroke="#cf6f93"
                    strokeLinejoin="round"
                    strokeWidth="2.5"
                  />
                  <path
                    d="m26 34-5-12 15 9c-4 1-7 2-10 4Zm44 0 5-12-15 9c4 1 7 2 10 4Z"
                    fill="#f5a9c2"
                  />
                  <path
                    d="M14 52c0-20 14-34 34-34s34 14 34 34v8c0 17-13 27-34 27S14 77 14 60Z"
                    fill="url(#piggy-face)"
                    stroke="#cf6f93"
                    strokeLinejoin="round"
                    strokeWidth="2.5"
                  />
                  <circle cx="35" cy="51" r="2.5" fill="#71364c" />
                  <circle cx="61" cy="51" r="2.5" fill="#71364c" />
                  <ellipse cx="27" cy="62" rx="6" ry="3.5" fill="#ee91b1" opacity=".8" />
                  <ellipse cx="69" cy="62" rx="6" ry="3.5" fill="#ee91b1" opacity=".8" />
                  <ellipse
                    cx="48"
                    cy="62"
                    rx="15"
                    ry="11"
                    fill="#f6a8c1"
                    stroke="#cf6f93"
                    strokeWidth="2"
                  />
                  <ellipse cx="42.5" cy="62" rx="2" ry="2.8" fill="#a8476b" />
                  <ellipse cx="53.5" cy="62" rx="2" ry="2.8" fill="#a8476b" />
                  <path
                    d="M41 74q7 6 14 0"
                    fill="none"
                    stroke="#a8476b"
                    strokeLinecap="round"
                    strokeWidth="2"
                  />
                  <path
                    d="m47 12 1.5 3.5L52 17l-3.5 1.5L47 22l-1.5-3.5L42 17l3.5-1.5Z"
                    fill="#e987aa"
                  />
                  <path
                    d="m10 46 1.2 2.8L14 50l-2.8 1.2L10 54l-1.2-2.8L6 50l2.8-1.2Z"
                    fill="#e987aa"
                  />
                  <path
                    d="m84 43 1.2 2.8L88 47l-2.8 1.2L84 51l-1.2-2.8L80 47l2.8-1.2Z"
                    fill="#e987aa"
                  />
                </svg>
              </h1>
            </header>
            <div className="about-card">
              <p className="about-reminder">
                <strong>reminder :</strong> ဒီနေ့ စုထားတဲ့ ငွေသေးသေးလေးတွေက
                ကိုယ်လိုအပ်တဲ့အချိန်ရောက်တဲ့အခါ ဘယ်သူဆီမှာ မျက်နှာငယ်စရာမလိုပဲ
                သုံးနိုင်မဲ့ အားကိုးရာလေးတွေဖြစ်လာမှာပါ။
              </p>
              <p className="about-therefore">ဒါကြောင့်</p>
              <ul className="about-list">
                <li>
                  <span aria-hidden="true">♡</span>
                  <strong>ဝင်ငွေရတာနဲ့ အရင်ဆုံးစုပါ။</strong>
                </li>
                <li>
                  <span aria-hidden="true">♡</span>
                  <strong>မလိုအပ်တာတွေ ဝယ်ဖို့ စိတ်ကိုထိန်းပါ။</strong>
                </li>
                <li>
                  <span aria-hidden="true">♡</span>
                  <strong>ပမာဏနည်းနည်းလေးပဲဖြစ်ဖြစ် ပုံမှန်စုပါ။</strong>
                </li>
                <li>
                  <span aria-hidden="true">♡</span>
                  <strong>ကိုယ့်ရဲ့ Financial Goals တွေ သတ်မှတ်ထားပါ။</strong>
                </li>
                <li>
                  <span aria-hidden="true">♡</span>
                  <strong>အနာဂတ်အတွက် ကိုယ့်ကိုယ်ကို တာဝန်ယူပါ။</strong>
                </li>
              </ul>
              <p className="about-ending">
                တစ်နေ့ကျရင် အတိတ်က ကိုယ့်ကိုယ်ကို ကျေးဇူးတင်မိစေဖို့ ဒီနေ့ကစပြီး
                ငွေစုပါ။
              </p>
              <p className="about-credit">
                Idea by <strong>Rain Study Diary</strong>
              </p>
            </div>
            <section
              aria-labelledby="data-backup-title"
              className="about-card about-backup-card"
            >
              <header className="about-backup-heading">
                <span className="about-kicker">MOVE YOUR DATA</span>
                <h2 id="data-backup-title">Backup &amp; transfer</h2>
                <p>
                  Export your challenge progress, custom challenges, claimed
                  badges, monthly goal, and goal photo to move them to another
                  device.
                </p>
              </header>
              <div className="about-backup-actions">
                <button
                  className="annual-primary-button"
                  disabled={isExportingBackup || isImportingBackup}
                  onClick={exportAllData}
                  type="button"
                >
                  {isExportingBackup ? "Preparing backup…" : "Export all data"}
                </button>
                <button
                  className="annual-secondary-button"
                  disabled={isExportingBackup || isImportingBackup}
                  onClick={() => backupFileInputRef.current?.click()}
                  type="button"
                >
                  Choose backup to import
                </button>
                <input
                  accept=".json,application/json"
                  aria-label="Choose a Piggy Save backup file"
                  hidden
                  onChange={handleBackupFileChange}
                  ref={backupFileInputRef}
                  type="file"
                />
              </div>
              <p className="about-backup-note">
                Importing replaces the data currently saved on this device.
                Review the file before confirming the import.
              </p>
              {pendingBackup && (
                <div
                  aria-labelledby="backup-confirmation-title"
                  className="about-backup-confirmation"
                  role="group"
                >
                  <div>
                    <h3 id="backup-confirmation-title">Confirm data import</h3>
                    <p>
                      Import <strong>{pendingBackup.fileName}</strong> and
                      replace this device’s saved data?
                    </p>
                  </div>
                  <div className="about-backup-actions">
                    <button
                      className="annual-danger-button"
                      disabled={isImportingBackup}
                      onClick={importBackup}
                      type="button"
                    >
                      {isImportingBackup ? "Importing…" : "Replace current data"}
                    </button>
                    <button
                      className="annual-secondary-button"
                      disabled={isImportingBackup}
                      onClick={() => setPendingBackup(null)}
                      type="button"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
              {backupStatus && (
                <p className="about-backup-status" role="status">
                  {backupStatus}
                </p>
              )}
              {backupError && (
                <p className="about-backup-error" role="alert">
                  {backupError}
                </p>
              )}
            </section>
            <section
              aria-labelledby="temporary-test-title"
              className="about-card temporary-test-card"
            >
              <header className="about-backup-heading">
                <span className="about-kicker">TEMPORARY TEST</span>
                <h2 id="temporary-test-title">Unlock flow controls</h2>
                <p>
                  Test the 30-day and monthly unlock flows without changing
                  saved amounts or real calendar data.
                </p>
              </header>
              <div className="temporary-test-status" role="status">
                <span>
                  30-day cooldown:{" "}
                  <strong>
                    {isTemporaryTestMode ? "Instant unlock" : "24 hours"}
                  </strong>
                </span>
                <span>
                  Monthly test offset:{" "}
                  <strong>{temporaryMonthOffset} month(s)</strong>
                </span>
              </div>
              <div className="about-backup-actions">
                <button
                  className={
                    isTemporaryTestMode
                      ? "annual-danger-button"
                      : "annual-primary-button"
                  }
                  onClick={toggleTemporaryTestMode}
                  type="button"
                >
                  {isTemporaryTestMode
                    ? "Disable instant 30-day unlock"
                    : "Enable instant 30-day unlock"}
                </button>
                <button
                  className="annual-secondary-button"
                  disabled={temporaryMonthOffset >= 11}
                  onClick={advanceTemporaryMonth}
                  type="button"
                >
                  Advance 1 test month
                </button>
                <button
                  className="annual-secondary-button"
                  disabled={temporaryMonthOffset === 0}
                  onClick={resetTemporaryMonth}
                  type="button"
                >
                  Reset test month
                </button>
                <button
                  className="annual-danger-button"
                  onClick={removeTemporaryTestMode}
                  type="button"
                >
                  Remove temporary test
                </button>
              </div>
            </section>
          </section>
        ) : isAnnualGoalPage ? (
          <AnnualGoalPage
            onGoalChange={handleAnnualGoalChange}
            temporaryMonthOffset={temporaryMonthOffset}
            temporaryTestMode={isTemporaryTestMode}
          />
        ) : isBadgesPage ? (
          <BadgesPage
            claimError={badgeClaimError}
            claimedBadgeIds={claimedBadgeIds}
            completedDayCount={completedDays.length}
            onClaimBadge={handleClaimBadge}
            onRetryClaims={retryBadgeClaimLoad}
          />
        ) : (
          <>
        <header className="animate-fade-up mt-8 text-center">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/80 bg-white/50 px-4 py-2 text-[10px] font-bold uppercase tracking-[0.24em] text-rose-800 shadow-sm backdrop-blur">
            <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
            Your little savings ritual
          </div>
          <h1 className="font-display text-4xl font-extrabold tracking-[0.12em] text-rose-700 drop-shadow-sm sm:text-6xl">
            {isCustomChallenge ? (
              challenge.title
            ) : (
              <>
                {formatKs(challenge.goal)}
                <span className="ml-2 text-2xl font-semibold tracking-[0.2em] sm:text-4xl">
                  Ks
                </span>
              </>
            )}
          </h1>
          {isCustomChallenge && (
            <p className="mt-2 text-lg font-bold text-rose-800">
              {formatCompactKs(challenge.goal)}
            </p>
          )}
          <p className="mt-3 text-xs font-semibold uppercase tracking-[0.32em] text-slate-800 sm:text-sm">
            30 days · piggy saving challenge
          </p>
        </header>

        <section
          aria-label="Savings progress"
          className="progress-panel animate-fade-up mt-6"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="piggy-bubble">
                <PiggyIcon className="h-7 w-7" />
              </div>
              <div>
                <p className="text-sm font-bold text-rose-950">Look at you go!</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {completedDays.length} of 30 days complete
                </p>
              </div>
            </div>
            <span className="rounded-full bg-rose-100 px-3 py-1.5 text-xs font-bold text-rose-800">
              {percentComplete}%
            </span>
          </div>
          <div
            aria-label={`${percentComplete}% saved`}
            aria-valuemax="100"
            aria-valuemin="0"
            aria-valuenow={percentComplete}
            className="progress-track mt-4"
            role="progressbar"
          >
            <div
              className="progress-fill"
              style={{ width: `${percentComplete}%` }}
            />
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="font-bold text-rose-800">
              {formatCompactKs(savedAmount)} saved
            </span>
            <span className="text-slate-500">
              of {formatCompactKs(challenge.goal)}
            </span>
          </div>
        </section>

        {storageError && (
          <p
            className="mt-4 rounded-xl border border-rose-300 bg-white/80 px-4 py-3 text-center text-sm text-rose-900"
            role="status"
          >
            {storageError}
          </p>
        )}

        <section className="mt-8 sm:mt-10">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3 px-1">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.26em] text-rose-800">
                Feed your piggy every day!
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {isTemporaryTestMode
                  ? "Temporary test mode: every next day unlocks instantly."
                  : "Save the unlocked day; the next day opens 24 hours later."}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <button
                className="reset-button"
                onClick={() => setIsBreakdownOpen(true)}
                type="button"
              >
                Show total &amp; 30 days
              </button>
              <button
                aria-label="Download the full challenge progress as a PNG"
                className="reset-button"
                onClick={downloadProgressPng}
                title="Download the full challenge progress as a PNG"
                type="button"
              >
                Download PNG
              </button>
              <button
                className="reset-button"
                disabled={completedDays.length === 0}
                onClick={resetChallenge}
                type="button"
              >
                Reset this goal
              </button>
            </div>
          </div>
          {downloadError && (
            <p
              className="mb-4 rounded-xl border border-rose-300 bg-white/80 px-4 py-3 text-sm text-rose-900"
              role="alert"
            >
              {downloadError}
            </p>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
            {dailyAmounts.map((amount, index) => {
              const day = index + 1;
              const isComplete = completedDays.includes(day);
              const isAvailable = day === nextDay && isNextDayUnlocked;
              const isWaiting = day === nextDay && !isNextDayUnlocked;
              const statusText = isComplete
                ? "Saved"
                : isAvailable
                  ? "Ready to save"
                  : isWaiting
                    ? `Unlocks in ${formatCountdown(timeUntilUnlock)}`
                    : "Locked";
              return (
                <button
                  aria-label={`Day ${day}, ${formatKs(amount)} Ks, ${statusText}`}
                  aria-pressed={isComplete}
                  className={`day-card ${isComplete ? "day-card-complete" : isAvailable ? "day-card-ready" : "day-card-locked"}`}
                  disabled={!isAvailable}
                  key={`${challenge.id}-${day}`}
                  onClick={() => completeDay(day)}
                  type="button"
                >
                  <span className="day-icon-wrap">
                    {isComplete ? (
                      <svg
                        aria-hidden="true"
                        className="h-5 w-5"
                        fill="none"
                        viewBox="0 0 24 24"
                      >
                        <path
                          d="m5 12.5 4.2 4.2L19 7"
                          stroke="currentColor"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth="2"
                        />
                      </svg>
                    ) : isAvailable ? (
                      <PiggyIcon className="h-5 w-5" />
                    ) : (
                      <svg
                        aria-hidden="true"
                        className="h-5 w-5"
                        fill="none"
                        viewBox="0 0 24 24"
                      >
                        <rect
                          height="10"
                          rx="2"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          width="14"
                          x="5"
                          y="10"
                        />
                        <path
                          d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v2"
                          stroke="currentColor"
                          strokeLinecap="round"
                          strokeWidth="1.8"
                        />
                      </svg>
                    )}
                  </span>
                  <span className="mt-1 text-[11px] font-medium uppercase tracking-[0.08em] text-slate-500">
                    Day {day}
                  </span>
                  <span className="mt-0.5 text-lg font-bold leading-tight text-slate-900">
                    {formatKs(amount)}
                  </span>
                  <span className="text-[10px] font-medium tracking-wide text-slate-500">
                    Ks
                  </span>
                  <span
                    className={`day-card-status ${isComplete ? "day-card-status-complete" : isAvailable ? "day-card-status-ready" : isWaiting ? "day-card-status-waiting" : "day-card-status-locked"}`}
                  >
                    {statusText}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <footer className="pb-4 pt-8 text-center text-[11px] text-slate-500">
          Little steps add up. Your progress stays on this device.
        </footer>
          </>
        )}
      </div>

      {isCustomModalOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setIsCustomModalOpen(false);
            }
          }}
        >
          <section
            aria-labelledby="custom-challenge-title"
            aria-modal="true"
            className="challenge-modal"
            role="dialog"
          >
            <button
              aria-label="Close custom challenge form"
              className="modal-close"
              onClick={() => setIsCustomModalOpen(false)}
              type="button"
            >
              ×
            </button>
            <div className="piggy-bubble mx-auto mb-4">
              <PiggyIcon className="h-7 w-7" />
            </div>
            <h2
              className="text-center font-display text-2xl font-extrabold text-rose-900"
              id="custom-challenge-title"
            >
              Make it your own
            </h2>
            <p className="mx-auto mt-2 max-w-sm text-center text-sm leading-6 text-slate-600">
              Give your challenge a name and total goal. We’ll randomly split
              the goal into 30 daily amounts that add up exactly.
            </p>
            <form className="mt-6" onSubmit={createCustomChallenge}>
              <label
                className="mb-2 block text-sm font-bold text-rose-950"
                htmlFor="custom-challenge-name"
              >
                Challenge title
              </label>
              <div className="goal-input-wrap">
                <input
                  autoFocus
                  aria-describedby={
                    customTitleError ? "custom-title-error" : undefined
                  }
                  aria-invalid={Boolean(customTitleError)}
                  id="custom-challenge-name"
                  maxLength={40}
                  onChange={(event) => {
                    setCustomTitleInput(event.target.value);
                    setCustomTitleError("");
                  }}
                  placeholder="e.g. New laptop fund"
                  type="text"
                  value={customTitleInput}
                />
              </div>
              {customTitleError && (
                <p
                  className="mt-2 text-sm font-medium text-rose-800"
                  id="custom-title-error"
                  role="alert"
                >
                  {customTitleError}
                </p>
              )}
              <label
                className="mb-2 mt-4 block text-sm font-bold text-rose-950"
                htmlFor="custom-goal"
              >
                Total savings goal
              </label>
              <div className="goal-input-wrap">
                <input
                  id="custom-goal"
                  inputMode="numeric"
                  max="1000000000"
                  min="30000"
                  onChange={(event) => {
                    setCustomGoalInput(event.target.value);
                    setCustomGoalError("");
                  }}
                  placeholder="e.g. 250000"
                  step="1000"
                  type="number"
                  value={customGoalInput}
                />
                <span>Ks</span>
              </div>
              <p className="mt-2 text-xs text-slate-500">
                Minimum 30,000 Ks · amount must be in steps of 1,000 Ks
              </p>
              {customGoalError && (
                <p className="mt-3 text-sm font-medium text-rose-800" role="alert">
                  {customGoalError}
                </p>
              )}
              <button className="modal-primary mt-6 w-full" type="submit">
                Randomly assign 30 days
              </button>
            </form>
          </section>
        </div>
      )}

      {isBreakdownOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setIsBreakdownOpen(false);
            }
          }}
        >
          <section
            aria-labelledby="breakdown-title"
            aria-modal="true"
            className="challenge-modal breakdown-modal"
            role="dialog"
          >
            <button
              aria-label="Close savings total"
              className="modal-close"
              onClick={() => setIsBreakdownOpen(false)}
              type="button"
            >
              ×
            </button>
            <p className="text-center text-[10px] font-bold uppercase tracking-[0.25em] text-rose-800">
              Your 30-day plan
            </p>
            <h2
              className="mt-1 text-center font-display text-3xl font-extrabold text-rose-900"
              id="breakdown-title"
            >
              {formatCompactKs(challenge.goal)}
            </h2>
            <div className="total-summary mt-5">
              <div>
                <span>Saved so far</span>
                <strong>{formatCompactKs(savedAmount)}</strong>
              </div>
              <div>
                <span>Still to save</span>
                <strong>{formatCompactKs(challenge.goal - savedAmount)}</strong>
              </div>
            </div>
            {isNewlyCreated && (
              <p className="creation-success mt-4" role="status">
                <span aria-hidden="true">✓</span>
                  {challenge.title} created successfully!
              </p>
            )}
            <div className="breakdown-list mt-5">
              {dailyAmounts.map((amount, index) => {
                const day = index + 1;
                const isComplete = completedDays.includes(day);
                return (
                  <div
                    className={`breakdown-row ${isComplete ? "breakdown-row-complete" : ""}`}
                    key={`breakdown-${challenge.id}-${day}`}
                  >
                    <span>Day {day}</span>
                    <strong>{formatCompactKs(amount)}</strong>
                    <span>{isComplete ? "Saved" : "To go"}</span>
                  </div>
                );
              })}
            </div>
            <button
              className="modal-primary mt-5 w-full"
              onClick={() => {
                setIsBreakdownOpen(false);
                setIsNewlyCreated(false);
              }}
              type="button"
            >
              Back to challenge
            </button>
          </section>
        </div>
      )}

      {challengeToStart && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setChallengeToStart(null);
              setIsNewlyCreated(false);
            }
          }}
        >
          <section
            aria-describedby="start-challenge-warning"
            aria-labelledby="start-challenge-title"
            aria-modal="true"
            className="challenge-modal delete-modal"
            role="dialog"
          >
            <button
              aria-label="Cancel starting challenge"
              className="modal-close"
              onClick={() => {
                setChallengeToStart(null);
                setIsNewlyCreated(false);
              }}
              type="button"
            >
              ×
            </button>
            <h2
              className="text-center font-display text-2xl font-extrabold text-rose-900"
              id="start-challenge-title"
            >
              Start this challenge?
            </h2>
            <p
              className="mt-3 text-center text-sm leading-6 text-slate-600"
              id="start-challenge-warning"
            >
              Starting{" "}
              <strong>
                {challengeToStart.title ??
                  `${formatCompactKs(challengeToStart.goal)} challenge`}
              </strong>{" "}
              will clear the current{" "}
              <strong>
                {isCustomChallenge
                  ? challenge.title
                  : `${formatCompactKs(challenge.goal)} challenge`}
              </strong>{" "}
              progress ({completedDays.length} of 30 days) and restart its
              unclaimed 30-day badge progress. Claimed badges stay saved.
              Progress already saved under the selected challenge will remain.
            </p>
            <div className="mt-6 grid grid-cols-2 gap-3">
              <button
                className="modal-secondary"
                onClick={() => {
                  setChallengeToStart(null);
                  setIsNewlyCreated(false);
                }}
                type="button"
              >
                Keep current
              </button>
              <button
                className="modal-primary"
                onClick={startSelectedChallenge}
                type="button"
              >
                Start challenge
              </button>
            </div>
          </section>
        </div>
      )}

      {challengeToDelete && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setChallengeToDelete(null);
            }
          }}
        >
          <section
            aria-labelledby="delete-challenge-title"
            aria-modal="true"
            className="challenge-modal delete-modal"
            role="dialog"
          >
            <button
              aria-label="Cancel delete"
              className="modal-close"
              onClick={() => setChallengeToDelete(null)}
              type="button"
            >
              ×
            </button>
            <h2
              className="text-center font-display text-2xl font-extrabold text-rose-900"
              id="delete-challenge-title"
            >
              Delete this challenge?
            </h2>
            <p className="mt-3 text-center text-sm leading-6 text-slate-600">
              This will remove “{challengeToDelete.title}” (
              {formatCompactKs(challengeToDelete.goal)}) and its saved-day
              progress from this device.
            </p>
            <div className="mt-6 grid grid-cols-2 gap-3">
              <button
                className="modal-secondary"
                onClick={() => setChallengeToDelete(null)}
                type="button"
              >
                Keep it
              </button>
              <button
                className="modal-danger"
                onClick={deleteCustomChallenge}
                type="button"
              >
                Delete challenge
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}

export default App;
