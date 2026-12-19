import { useEffect, useMemo, useState } from "react";
import { BADGE_COUNT, getBadgeProgress } from "./badgeData.js";
import { loadAnnualGoal } from "./annualGoalStorage.js";

function formatKs(amount) {
  return new Intl.NumberFormat("en-US").format(amount);
}

function HomeDashboard({
  badgeClaimError,
  claimedBadgeIds,
  challengeGoal,
  challengeName,
  challengeSavedAmount,
  completedDayCount,
  onOpenBadges,
  onOpenChallenge,
  onOpenGoal,
}) {
  const [goal, setGoal] = useState(null);
  const [isLoadingGoal, setIsLoadingGoal] = useState(true);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let isCurrent = true;
    setIsLoadingGoal(true);
    setLoadError("");

    loadAnnualGoal()
      .then((savedGoal) => {
        if (isCurrent) setGoal(savedGoal);
      })
      .catch((error) => {
        console.error("Could not read the annual goal for the home dashboard.", error);
        if (isCurrent) {
          setLoadError(
            "Your monthly goal progress could not be loaded from this browser.",
          );
        }
      })
      .finally(() => {
        if (isCurrent) setIsLoadingGoal(false);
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
  const annualMonthsWithSavings = goal
    ? goal.monthlyAmounts.filter((amount) => amount > 0).length
    : 0;
  const annualProgressPercent = goal?.target
    ? Math.min(100, Math.round((annualSavedAmount / goal.target) * 100))
    : 0;
  const dayProgressPercent = Math.min(
    100,
    Math.round((completedDayCount / 30) * 100),
  );
  const badges = useMemo(
    () =>
      getBadgeProgress(
        goal?.target ?? null,
        annualSavedAmount,
        completedDayCount,
        annualMonthsWithSavings,
      ),
    [annualMonthsWithSavings, annualSavedAmount, completedDayCount, goal],
  );
  const claimedBadges = badges.filter(({ index }) =>
    claimedBadgeIds.includes(index),
  );

  return (
    <section aria-labelledby="home-dashboard-title" className="home-dashboard">
      <header className="home-dashboard-heading">
        <span className="about-kicker">Your savings at a glance</span>
        <h1 id="home-dashboard-title">Welcome to Piggy Save</h1>
        <p>Small steps in your challenges add up to something meaningful.</p>
      </header>

      <div className="home-dashboard-grid">
        <article className="home-summary-card">
          <div className="home-summary-card-heading">
            <div>
              <span className="annual-goal-eyebrow">30-DAY CHALLENGE</span>
              <h2>{challengeName}</h2>
            </div>
            <span aria-hidden="true" className="home-summary-icon">
              30
            </span>
          </div>
          <p className="home-summary-primary">
            {completedDayCount} <span>of 30 days complete</span>
          </p>
          <div
            aria-label={`${completedDayCount} of 30 challenge days complete`}
            aria-valuemax="30"
            aria-valuemin="0"
            aria-valuenow={completedDayCount}
            className="home-summary-progress-track"
            role="progressbar"
          >
            <div
              className="home-summary-progress-fill"
              style={{ width: `${dayProgressPercent}%` }}
            />
          </div>
          <p className="home-summary-detail">
            {formatKs(challengeSavedAmount)} of {formatKs(challengeGoal)} Ks saved
          </p>
          <button
            className="annual-secondary-button"
            onClick={onOpenChallenge}
            type="button"
          >
            Continue challenge
          </button>
        </article>

        <article className="home-summary-card">
          <div className="home-summary-card-heading">
            <div>
              <span className="annual-goal-eyebrow">MONTHLY GOAL</span>
              <h2>{goal?.title ?? "Your monthly goal"}</h2>
            </div>
            <span aria-hidden="true" className="home-summary-icon">
              12
            </span>
          </div>
          {isLoadingGoal ? (
            <p className="home-summary-detail" role="status">
              Loading your goal…
            </p>
          ) : loadError ? (
            <div className="home-dashboard-error" role="alert">
              <p>{loadError}</p>
              <button
                className="annual-text-button"
                onClick={() => setLoadAttempt((attempt) => attempt + 1)}
                type="button"
              >
                Try again
              </button>
            </div>
          ) : goal ? (
            <>
              <p className="home-summary-primary">
                {goal.target === null
                  ? `${annualMonthsWithSavings} / 12`
                  : `${annualProgressPercent}%`}{" "}
                <span>
                  {goal.target === null ? "months with savings" : "saved"}
                </span>
              </p>
              <div
                aria-label={
                  goal.target === null
                    ? `${annualMonthsWithSavings} of 12 months with savings`
                    : `${annualProgressPercent}% of monthly goal saved`
                }
                aria-valuemax={goal.target === null ? 12 : 100}
                aria-valuemin="0"
                aria-valuenow={
                  goal.target === null
                    ? annualMonthsWithSavings
                    : annualProgressPercent
                }
                className="home-summary-progress-track"
                role="progressbar"
              >
                <div
                  className="home-summary-progress-fill"
                  style={{
                    width: `${
                      goal.target === null
                        ? (annualMonthsWithSavings / 12) * 100
                        : annualProgressPercent
                    }%`,
                  }}
                />
              </div>
              <p className="home-summary-detail">
                {goal.target === null
                  ? `${formatKs(annualSavedAmount)} Ks saved so far`
                  : `${formatKs(annualSavedAmount)} of ${formatKs(goal.target)} Ks saved`}
              </p>
            </>
          ) : (
            <>
              <p className="home-summary-primary">
                0% <span>saved</span>
              </p>
              <div
                aria-label="0% of monthly goal saved"
                aria-valuemax="100"
                aria-valuemin="0"
                aria-valuenow="0"
                className="home-summary-progress-track"
                role="progressbar"
              >
                <div
                  className="home-summary-progress-fill"
                  style={{ width: "0%" }}
                />
              </div>
              <p className="home-summary-empty">
                Create a monthly goal to track your savings through the year and unlock monthly badges.
              </p>
            </>
          )}
          {!isLoadingGoal && !loadError && (
            <button
              className="annual-secondary-button"
              onClick={onOpenGoal}
              type="button"
            >
              {goal ? "View monthly goal" : "Create a monthly goal"}
            </button>
          )}
        </article>
      </div>

      <section
        aria-label="Your claimed badge collection"
        className="home-achievements"
      >
        <div className="home-achievements-heading">
          <div>
            <span className="annual-goal-eyebrow">YOUR ACHIEVEMENTS</span>
          </div>
          <strong aria-label={`${claimedBadges.length} of ${BADGE_COUNT} badges claimed`}>
            {claimedBadges.length} / {BADGE_COUNT}
          </strong>
        </div>
        {claimedBadges.length > 0 ? (
          <div aria-label="Claimed badge icons" className="home-badge-icons">
            {claimedBadges.map((badge) => (
              <span
                aria-label={`${badge.name} badge claimed`}
                className="home-badge-icon"
                key={badge.index}
                role="img"
                style={{
                  backgroundPosition: `${(badge.index % 4) * (100 / 3)}% ${Math.floor(badge.index / 4) * (100 / 3)}%`,
                }}
                title={badge.name}
              />
            ))}
          </div>
        ) : (
          <p
            className="home-summary-empty"
            role={badgeClaimError ? "alert" : undefined}
          >
            {badgeClaimError ||
              "Claim an unlocked badge on the Badges page to add it to your collection."}
          </p>
        )}
        <button
          className="annual-text-button"
          onClick={onOpenBadges}
          type="button"
        >
          View all badges
        </button>
      </section>
    </section>
  );
}

export default HomeDashboard;
