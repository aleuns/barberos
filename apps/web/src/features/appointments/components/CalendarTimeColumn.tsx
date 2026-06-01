import { SLOT_HEIGHT, type TimeSlot } from '../utils/timeSlots';

type CalendarTimeColumnProps = {
  slots: TimeSlot[];
};

export function CalendarTimeColumn({ slots }: CalendarTimeColumnProps) {
  return (
    <div className="sticky left-0 z-20 border-r border-stone-200 bg-white">
      {slots.map((slot) => (
        <div key={slot.time} className="border-t border-stone-200 px-1.5 text-[11px] text-stone-500 sm:px-3 sm:text-xs" style={{ height: SLOT_HEIGHT }}>
          <div className="-translate-y-2 text-center sm:text-left">{slot.isHour ? <span className="font-semibold text-stone-700">{slot.time}</span> : <span>{slot.time.slice(3)}</span>}</div>
        </div>
      ))}
    </div>
  );
}