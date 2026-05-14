export const BUSINESS_START_HOUR = 8;
export const BUSINESS_END_HOUR = 20;
export const SLOT_MINUTES = 15;
export const SLOT_HEIGHT = 36;
export const TIME_COLUMN_WIDTH = 84;
export const BARBER_COLUMN_WIDTH = 248;
export const SHORT_SCROLL_MINUTES = 60;
export const HALF_DAY_MINUTES = ((BUSINESS_END_HOUR - BUSINESS_START_HOUR) * 60) / 2;

export type TimeSlot = {
  index: number;
  minutes: number;
  time: string;
  isHour: boolean;
};

export function minutesToTime(minutes: number) {
  const hours = String(Math.floor(minutes / 60)).padStart(2, '0');
  const mins = String(minutes % 60).padStart(2, '0');
  return `${hours}:${mins}`;
}

export function parseTimeToMinutes(time: string) {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

export function createTimeSlots() {
  const startMinutes = BUSINESS_START_HOUR * 60;
  const endMinutes = BUSINESS_END_HOUR * 60;
  const totalSlots = (endMinutes - startMinutes) / SLOT_MINUTES;

  return Array.from({ length: totalSlots }, (_, index) => {
    const minutes = startMinutes + index * SLOT_MINUTES;
    return {
      index,
      minutes,
      time: minutesToTime(minutes),
      isHour: minutes % 60 === 0,
    } satisfies TimeSlot;
  });
}

export function slotIndexToTime(slotIndex: number) {
  const startMinutes = BUSINESS_START_HOUR * 60;
  return minutesToTime(startMinutes + slotIndex * SLOT_MINUTES);
}

export function getDayGridHeight(slotCount: number) {
  return slotCount * SLOT_HEIGHT;
}