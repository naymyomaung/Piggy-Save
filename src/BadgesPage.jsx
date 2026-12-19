import { useEffect, useMemo, useState } from "react";
import { loadAnnualGoal } from "./annualGoalStorage.js";
import { getBadgeProgress } from "./badgeData.js";

function formatKs(amount) {
  return new Intl.NumberFormat("en-US").format(amount);
}

function formatPercent(amount) {
  return `${Number(amount.toFixed(2))}%`;
}

function BadgesPage({ completedDayCount }) {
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
      getBadgeProgress(
        goal?.target ?? null,
        annualSavedAmount,
        completedDayCount,
      ),
    [annualSavedAmount, completedDayCount, goal],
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

      {[
        {
          title: "Monthly goal badges",
          description:
            "Unlock one badge at each 12.5% milestone of your yearly savings target.",
          items: annualBadges,
          label: "Monthly goal badges",
        },
        {
          title: "30-day challenge badges",
          description:
            "Unlock badges as you complete challenge days: one about every 4 days.",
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
            {group.items.map((badge) => (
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
                    {` · ${badge.source === "annual" ? "MONTHLY" : "30-DAY"}`}
                    {badge.unlocked && ` · ${badge.category}`}
                  </span>
                  <h2 className="badge-card-name" lang="my">
                    {badge.unlocked ? badge.name : "??"}
                  </h2>
                  <p className="badge-card-milestone">
                    {badge.source === "annual"
                      ? `${formatPercent(badge.thresholdPercent)} savings milestone`
                      : `${badge.challengeDayThreshold} of 30 days`}
                  </p>
                  <div className="badge-card-progress">
                    <div className="badge-card-progress-heading">
                      <span>Progress</span>
                      <span>
                        {badge.source === "annual"
                          ? badge.annualThreshold === null
                            ? "Set a goal to begin"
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
                  <span
                    className={`badge-card-status ${badge.unlocked ? "badge-card-status-unlocked" : ""}`}
                  >
                    {badge.unlocked
                      ? "Unlocked"
                      : badge.source === "challenge"
                        ? "Locked · complete days"
                        : "Locked · keep saving"}
                  </span>
                </div>
              </article>
            ))}
          </div>
        </section>
      ))}
      <p className="badge-page-footnote">
        Monthly-goal badges follow your savings goal. Challenge badges follow the
        number of completed days in your selected 30-day challenge.
      </p>
    </section>
  );
}

export default BadgesPage;
