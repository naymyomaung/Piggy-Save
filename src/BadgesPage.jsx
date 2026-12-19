import { useEffect, useMemo, useRef, useState } from "react";
import { loadAnnualGoal } from "./annualGoalStorage.js";
import { getBadgeProgress } from "./badgeData.js";

function formatKs(amount) {
  return new Intl.NumberFormat("en-US").format(amount);
}

function formatPercent(amount) {
  return `${Number(amount.toFixed(2))}%`;
}

function BadgesPage({
  claimError,
  claimedBadgeIds,
  completedDayCount,
  onClaimBadge,
  onRetryClaims,
}) {
  const [goal, setGoal] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [celebrationBadge, setCelebrationBadge] = useState(null);
  const celebrationCloseRef = useRef(null);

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

  useEffect(() => {
    if (!celebrationBadge) return;

    celebrationCloseRef.current?.focus();
    function closeOnEscape(event) {
      if (event.key === "Escape") setCelebrationBadge(null);
    }

    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [celebrationBadge]);

  const annualSavedAmount = useMemo(
    () =>
      goal
        ? goal.monthlyAmounts.reduce((sum, amount) => sum + amount, 0)
        : 0,
    [goal],
  );
  const monthsWithSavings = goal
    ? goal.monthlyAmounts.filter((amount) => amount > 0).length
    : 0;
  const badges = useMemo(
    () =>
      getBadgeProgress(
        goal?.target ?? null,
        annualSavedAmount,
        completedDayCount,
        monthsWithSavings,
      ),
    [annualSavedAmount, completedDayCount, goal, monthsWithSavings],
  );
  const annualBadges = badges.filter(({ source }) => source === "annual");
  const challengeBadges = badges.filter(({ source }) => source === "challenge");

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
          Earn 8 badges from your monthly goal and 8 more as you complete the
          30-day challenge.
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

      {claimError && (
        <div className="annual-goal-alert" role="alert">
          <span>{claimError}</span>
          <button
            className="annual-text-button"
            onClick={onRetryClaims}
            type="button"
          >
            Try again
          </button>
        </div>
      )}

      {[
        {
          title: "Monthly goal badges",
          description: !goal || goal.target === null
            ? "Without a goal price, unlock badges by recording savings as each calendar month opens."
            : "Unlock one badge at each 12.5% milestone of your yearly savings target.",
          items: annualBadges,
          label: "Monthly goal badges",
        },
        {
          title: "30-day challenge badges",
          description:
            "Unclaimed progress follows the active challenge. Claimed badges stay saved when you start another.",
          items: challengeBadges,
          label: "30-day challenge badges",
        },
      ].map((group) => (
        <section
          aria-label={group.label}
          className="badge-group"
          key={group.label}
        >
          <header className="badge-group-heading">
            <div>
              <h2>{group.title}</h2>
              <p>{group.description}</p>
            </div>
          </header>
          <div className="badge-grid">
            {group.items.map((badge) => {
              const isClaimed = claimedBadgeIds.includes(badge.index);
              const isRevealed = badge.unlocked || isClaimed;

              return (
                <article
                  aria-label={
                    isClaimed
                      ? `Badge ${badge.index + 1}, ${badge.name}, claimed`
                      : badge.unlocked
                        ? `Badge ${badge.index + 1}, ${badge.name}, ready to claim`
                        : `Badge ${badge.index + 1}, locked`
                  }
                  className={`badge-card ${isRevealed ? "badge-card-unlocked" : "badge-card-locked"}`}
                  key={badge.index}
                >
                  {isRevealed && (
                    <button
                      aria-label={`Open congratulations for ${badge.name}`}
                      className="badge-card-open"
                      onClick={() => setCelebrationBadge(badge)}
                      type="button"
                    />
                  )}
                  <div className="badge-art-frame">
                    {isRevealed ? (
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
                  </div>
                  <div className="badge-card-details">
                    <span className="badge-card-number">
                      BADGE {String(badge.index + 1).padStart(2, "0")}
                      {` · ${badge.source === "annual" ? "MONTHLY" : "30-DAY"}`}
                      {isRevealed && ` · ${badge.category}`}
                    </span>
                    <h2 className="badge-card-name" lang="my">
                      {isRevealed ? badge.name : "??"}
                    </h2>
                    <p className="badge-card-milestone">
                      {badge.source === "annual"
                        ? badge.annualThreshold === null
                          ? `${badge.annualMonthThreshold} of 12 months with savings`
                          : `${formatPercent(badge.thresholdPercent)} savings milestone`
                        : `${badge.challengeDayThreshold} of 30 days`}
                    </p>
                    <div className="badge-card-progress">
                      <div className="badge-card-progress-heading">
                        <span>Progress</span>
                        <span>
                          {badge.source === "annual"
                            ? badge.annualThreshold === null
                              ? `${badge.progressAmount} / ${badge.annualMonthThreshold} months`
                              : `${formatKs(badge.progressAmount)} / ${formatKs(badge.annualThreshold)} Ks`
                            : `${badge.progressAmount} / ${badge.challengeDayThreshold} days`}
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
                    {isClaimed ? (
                      <span className="badge-card-status badge-card-status-unlocked">
                        Claimed
                      </span>
                    ) : badge.unlocked ? (
                      <button
                        className="badge-card-claim-button"
                        disabled={Boolean(claimError)}
                        onClick={() => {
                          if (onClaimBadge(badge.index)) {
                            setCelebrationBadge(badge);
                          }
                        }}
                        type="button"
                      >
                        Claim badge
                      </button>
                    ) : (
                      <span className="badge-card-status">
                        {badge.source === "challenge"
                          ? "Locked · complete days"
                          : "Locked · keep saving"}
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ))}
      {celebrationBadge && (
        <div className="badge-celebration-backdrop">
          <section
            aria-labelledby="badge-celebration-title"
            aria-modal="true"
            className="badge-celebration-modal"
            role="dialog"
          >
            <div aria-hidden="true" className="badge-celebration-confetti">
              {Array.from({ length: 14 }, (_, index) => (
                <span
                  key={index}
                  style={{ left: `${5 + index * 6.8}%` }}
                />
              ))}
            </div>
            <button
              aria-label="Close congratulations"
              className="badge-celebration-close"
              onClick={() => setCelebrationBadge(null)}
              ref={celebrationCloseRef}
              type="button"
            >
              ×
            </button>
            <div
              aria-hidden="true"
              className="badge-celebration-art"
              style={{
                backgroundPosition: `${(celebrationBadge.index % 4) * (100 / 3)}% ${Math.floor(celebrationBadge.index / 4) * (100 / 3)}%`,
              }}
            />
            <span className="badge-celebration-kicker">A little win!</span>
            <h2 id="badge-celebration-title">Congratulations!</h2>
            <p>
              {claimedBadgeIds.includes(celebrationBadge.index)
                ? "You claimed "
                : "You unlocked "}
              <strong lang="my">{celebrationBadge.name}</strong>
              {claimedBadgeIds.includes(celebrationBadge.index)
                ? "."
                : "! Claim it to save it to your collection."}
            </p>
            {claimError && (
              <p className="badge-celebration-error" role="alert">
                {claimError}
              </p>
            )}
            <p className="badge-celebration-note">
              Keep going and earn your next food badge!
            </p>
            {claimedBadgeIds.includes(celebrationBadge.index) ? (
              <button
                className="annual-primary-button"
                onClick={() => setCelebrationBadge(null)}
                type="button"
              >
                Awesome!
              </button>
            ) : (
              <div className="badge-celebration-actions">
                <button
                  className="annual-primary-button"
                  disabled={Boolean(claimError)}
                  onClick={() => onClaimBadge(celebrationBadge.index)}
                  type="button"
                >
                  Claim badge
                </button>
                <button
                  className="annual-text-button"
                  onClick={() => setCelebrationBadge(null)}
                  type="button"
                >
                  Maybe later
                </button>
              </div>
            )}
          </section>
        </div>
      )}
      <p className="badge-page-footnote">
        Monthly-goal badges follow your savings goal. Challenge badges follow the
        number of completed days in your selected 30-day challenge.
      </p>
    </section>
  );
}

export default BadgesPage;
