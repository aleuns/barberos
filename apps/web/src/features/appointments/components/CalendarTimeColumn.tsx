import { SLOT_HEIGHT, type TimeSlot } from '../utils/timeSlots';

type CalendarTimeColumnProps = {
  slots: TimeSlot[];
};

export function CalendarTimeColumn({ slots }: CalendarTimeColumnProps) {
  return (
    <div className="sticky left-0 z-20 border-r border-stone-200 bg-white">
      {slots.map((slot) => (
        <div key={slot.time} className="border-t border-stone-200 px-3 text-xs text-stone-500" style={{ height: SLOT_HEIGHT }}>
          <div className="-translate-y-2">{slot.isHour ? <span className="font-semibold text-stone-700">{slot.time}</span> : <span>{slot.time.slice(3)}</span>}</div>
        </div>
      ))}
    </div>
  );
}