import { useEffect, useMemo, useState } from "react";
import { loadAnnualGoal } from "./annualGoalStorage.js";

const BADGES = [
  { name: "မုန့်ဟင်းခါး", category: "noodles" },
  { name: "လက်ဖက်သုပ်", category: "salad" },
  { name: "ရှမ်းခေါက်ဆွဲ", category: "noodles" },
  { name: "အုန်းနို့ခေါက်ဆွဲ", category: "noodles" },
  { name: "ကြာဆံသုပ်", category: "salad" },
  { name: "မြန်မာထမင်းဟင်း", category: "rice" },
  { name: "ငါးထမင်းနယ်", category: "rice" },
  { name: "နန်းကြီးသုပ်", category: "noodles" },
  { name: "တို့ဟူးသုပ်", category: "salad" },
  { name: "စမူဆာ", category: "snacks" },
  { name: "အကြော်စုံ", category: "snacks" },
  { name: "ပလာတာ", category: "snacks" },
  { name: "ကောက်ညှင်းပေါင်း", category: "dessert" },
  { name: "ရွှေရင်အေး", category: "dessert" },
  { name: "မုန့်လက်ဆောင်း", category: "dessert" },
  { name: "ကြေးအိုး", category: "noodles" },
];

const BADGE_COUNT = BADGES.length;

function formatKs(amount) {
  return new Intl.NumberFormat("en-US").format(amount);
}

function formatPercent(amount) {
  return `${Number(amount.toFixed(2))}%`;
}

function BadgesPage({ onCreateGoal }) {
  const [goal, setGoal] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let isCurrent = true;
    setIsLoading(true);
    setLoadError("");

    loadAnnualGoal()
      .then((savedGoal) => {
        if (isCurrent) setGoal(savedGoal);
      })
      .catch((error) => {
        console.error("Could not read the annual goal for badge progress.", error);
        if (isCurrent) {
          setLoadError(
            "Badge progress could not be loaded from this browser. Check IndexedDB access and try again.",
          );
        }
      })
      .finally(() => {
        if (isCurrent) setIsLoading(false);
      });

    return () => {
      isCurrent = false;
    };
  }, [loadAttempt]);

  const annualSavedAmount = useMemo(
    () =>
      goal
        ? goal.monthlyAmounts.reduce((sum, amount) => sum + amount, 0)
        : 0,
    [goal],
  );
  const badges = useMemo(
    () =>
      BADGES.map((badge, index) => {
        const milestone = index + 1;
        const annualThreshold = goal
          ? Math.ceil((goal.target * milestone) / BADGE_COUNT)
          : null;
        const unlocked =
          Boolean(goal) &&
          annualSavedAmount * BADGE_COUNT >= goal.target * milestone;
        const progressAmount =
          annualThreshold === null
            ? 0
            : Math.min(annualSavedAmount, annualThreshold);
        const progressPercent =
          annualThreshold === null
            ? 0
            : Math.min(100, (annualSavedAmount / annualThreshold) * 100);

        return {
          ...badge,
          index,
          milestone,
          thresholdPercent: (milestone * 100) / BADGE_COUNT,
          annualThreshold,
          progressAmount,
          progressPercent,
          unlocked,
        };
      }),
    [annualSavedAmount, goal],
  );
  const unlockedCount = badges.filter(({ unlocked }) => unlocked).length;
  const nextBadge = badges.find(({ unlocked }) => !unlocked);
  const amountUntilNextBadge =
    goal && nextBadge
      ? Math.max(0, nextBadge.annualThreshold - annualSavedAmount)
      : 0;

  if (isLoading) {
    return (
      <section aria-live="polite" className="badge-page-loading">
        Loading your badges…
      </section>
    );
  }

  return (
    <section aria-labelledby="badge-page-title" className="badge-page">
      <header className="badge-page-heading">
        <span className="about-kicker">Little wins, worth celebrating</span>
        <h1 id="badge-page-title">Your savings badges</h1>
        <p>
          Earn Burmese food badges as you make progress toward your 12-month goal.
        </p>
      </header>

      {loadError && (
        <div className="annual-goal-alert" role="alert">
          <span>{loadError}</span>
          <button
            className="annual-text-button"
            onClick={() => setLoadAttempt((attempt) => attempt + 1)}
            type="button"
          >
            Try again
          </button>
        </div>
      )}

      <section aria-label="Badge progress" className="badge-progress-card">
        <div className="badge-progress-heading">
          <div>
            <p className="annual-goal-eyebrow">YOUR REWARD JOURNEY</p>
            <h2>
              {unlockedCount} of {BADGE_COUNT} unlocked
            </h2>
          </div>
        </div>
        <div
          aria-label={`${unlockedCount} of ${BADGE_COUNT} badges unlocked`}
          aria-valuemax={BADGE_COUNT}
          aria-valuemin="0"
          aria-valuenow={unlockedCount}
          className="progress-track badge-progress-track"
          role="progressbar"
        >
          <div
            className="progress-fill"
            style={{ width: `${(unlockedCount / BADGE_COUNT) * 100}%` }}
          />
        </div>

        <div className="badge-source-progress">
          <div>
            <span>12-month goal</span>
            <strong>
              {goal
                ? `${formatKs(annualSavedAmount)} / ${formatKs(goal.target)} Ks`
                : "Not set"}
            </strong>
          </div>
        </div>

        {nextBadge ? (
          <p className="badge-progress-note">
            {goal
              ? `Save ${formatKs(amountUntilNextBadge)} more Ks to unlock badge ${nextBadge.milestone}.`
              : `Create a 12-month goal to start unlocking badges.`}
          </p>
        ) : (
          <p className="badge-progress-note">
            You unlocked every badge. Congratulations!
          </p>
        )}

        <div className="badge-no-goal">
          <p>
            Each badge unlocks at the next 6.25% milestone of your 12-month
            target. Resetting or deleting the goal resets badge progress.
          </p>
          {!goal && (
            <button
              className="annual-primary-button"
              onClick={onCreateGoal}
              type="button"
            >
              Create a 12-month goal
            </button>
          )}
        </div>
      </section>

      <section aria-label="All 16 food badges" className="badge-grid">
        {badges.map((badge) => {
          return (
            <article
              aria-label={
                badge.unlocked
                  ? `Badge ${badge.index + 1}, ${badge.name}, unlocked`
                  : `Badge ${badge.index + 1}, locked`
              }
              className={`badge-card ${badge.unlocked ? "badge-card-unlocked" : "badge-card-locked"}`}
              key={badge.index}
            >
              <div className="badge-art-frame">
                {badge.unlocked ? (
                  <div
                    aria-hidden="true"
                    className="badge-food-art"
                    style={{
                      backgroundPosition: `${(badge.index % 4) * (100 / 3)}% ${Math.floor(badge.index / 4) * (100 / 3)}%`,
                    }}
                  />
                ) : (
                  <div aria-hidden="true" className="badge-art-mystery">
                    <span>??</span>
                  </div>
                )}
                {badge.unlocked && (
                  <span aria-hidden="true" className="badge-state-icon">
                    <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
                      <path
                        d="m5 12.5 4.2 4.2L19 7"
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="2"
                      />
                    </svg>
                  </span>
                )}
              </div>
              <div className="badge-card-details">
                <span className="badge-card-number">
                  BADGE {String(badge.index + 1).padStart(2, "0")}
                  {badge.unlocked && ` · ${badge.category}`}
                </span>
                <h2 className="badge-card-name" lang="my">
                  {badge.unlocked ? badge.name : "??"}
                </h2>
                <p className="badge-card-milestone">
                  {formatPercent(badge.thresholdPercent)} milestone
                </p>
                <div className="badge-card-progress">
                  <div className="badge-card-progress-heading">
                    <span>Progress</span>
                    <span>
                      {badge.annualThreshold === null
                        ? "Set a goal to begin"
                        : `${formatKs(badge.progressAmount)} / ${formatKs(badge.annualThreshold)} Ks`}
                    </span>
                  </div>
                  <div
                    aria-label={`Progress toward badge ${badge.index + 1}`}
                    aria-valuemax="100"
                    aria-valuemin="0"
                    aria-valuenow={Math.round(badge.progressPercent)}
                    className="badge-card-progress-track"
                    role="progressbar"
                  >
                    <div
                      className="badge-card-progress-fill"
                      style={{ width: `${badge.progressPercent}%` }}
                    />
                  </div>
                </div>
                <span
                  className={`badge-card-status ${badge.unlocked ? "badge-card-status-unlocked" : ""}`}
                >
                  {badge.unlocked ? "Unlocked" : "Locked · keep saving"}
                </span>
              </div>
            </article>
          );
        })}
      </section>
      <p className="badge-page-footnote">
        Badges are earned only through your 12-month goal. 30-day challenge
        progress does not affect badge unlocks.
      </p>
    </section>
  );
}

export default BadgesPage;
