export const BADGES = [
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

export const BADGE_COUNT = BADGES.length;
export const BADGES_PER_SOURCE = BADGE_COUNT / 2;

export function getBadgeProgress(
  target,
  savedAmount,
  completedDayCount = 0,
  monthsWithSavings = 0,
) {
  return BADGES.map((badge, index) => {
    const sourceIndex =
      index < BADGES_PER_SOURCE ? index : index - BADGES_PER_SOURCE;
    const milestone = sourceIndex + 1;
    const isAnnualBadge = index < BADGES_PER_SOURCE;
    const hasAnnualTarget = Number.isSafeInteger(target) && target > 0;
    const annualThreshold =
      isAnnualBadge && hasAnnualTarget
        ? Math.ceil((target * milestone) / BADGES_PER_SOURCE)
        : null;
    const annualMonthThreshold = isAnnualBadge
      ? Math.ceil((12 * milestone) / BADGES_PER_SOURCE)
      : null;
    const challengeDayThreshold = isAnnualBadge
      ? null
      : Math.ceil((30 * milestone) / BADGES_PER_SOURCE);
    const progressPercent = isAnnualBadge
      ? annualThreshold === null
        ? Math.min(100, (monthsWithSavings / annualMonthThreshold) * 100)
        : Math.min(100, (savedAmount / annualThreshold) * 100)
      : Math.min(100, (completedDayCount / challengeDayThreshold) * 100);

    return {
      ...badge,
      index,
      milestone,
      source: isAnnualBadge ? "annual" : "challenge",
      sourceIndex,
      thresholdPercent: (milestone * 100) / BADGES_PER_SOURCE,
      annualThreshold,
      annualMonthThreshold,
      challengeDayThreshold,
      progressAmount: isAnnualBadge
        ? annualThreshold === null
          ? Math.min(monthsWithSavings, annualMonthThreshold)
          : Math.min(savedAmount, annualThreshold)
        : Math.min(completedDayCount, challengeDayThreshold),
      progressPercent,
      unlocked: isAnnualBadge
        ? annualThreshold === null
          ? monthsWithSavings >= annualMonthThreshold
          : savedAmount >= annualThreshold
        : completedDayCount >= challengeDayThreshold,
    };
  });
}
