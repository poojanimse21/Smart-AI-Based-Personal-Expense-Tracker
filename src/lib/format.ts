export function formatINR(paise: number, options?: { showPlus?: boolean; showDecimals?: boolean }): string {
  const showPlus = options?.showPlus ?? false;
  const showDecimals = options?.showDecimals ?? true;
  const absRupees = Math.abs(paise) / 100;
  const formatted = absRupees.toLocaleString('en-IN', {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  });
  if (paise < 0) return `-₹${formatted}`;
  if (showPlus && paise > 0) return `+₹${formatted}`;
  return `₹${formatted}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatDateIST(dateIst: string): string {
  const parts = dateIst.split('-');
  if (parts.length !== 3) return dateIst;
  const [y, m, d] = parts;
  const monthIdx = Number(m) - 1;
  return `${d} ${MONTHS[monthIdx] ?? m} ${y}`;
}

export function formatPeriodLabel(ym: string): string {
  const parts = ym.split('-');
  if (parts.length !== 2) return ym;
  const [y, m] = parts;
  const monthIdx = Number(m) - 1;
  return `${MONTHS[monthIdx] ?? m} ${y}`;
}

export function getInitials(displayName: string): string {
  const words = displayName.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'RL';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
}
