import { useEffect, useState } from 'react';
import { subscribeToEventById } from '../services/eventService.js';
import { computeSeatMetrics } from '../utils/eventHelpers.js';

/**
 * Subscribe to live seat counts for a single event via Firestore onSnapshot.
 * Falls back cleanly to initialEvent metrics if Firestore listener is inactive.
 */
export default function useEventSeats(eventId, initialEvent = null) {
  const [liveEvent, setLiveEvent] = useState(initialEvent);
  const [listenerError, setListenerError] = useState(null);

  useEffect(() => {
    setLiveEvent(initialEvent);
  }, [initialEvent]);

  useEffect(() => {
    if (!eventId) return undefined;

    const unsubscribe = subscribeToEventById(
      eventId,
      (updated) => {
        if (updated) {
          setLiveEvent((prev) => ({
            ...(prev || {}),
            ...updated,
          }));
          setListenerError(null);
        }
      },
      (error) => {
        setListenerError(error?.message || 'Unable to listen for live seat updates.');
      }
    );

    return () => {
      unsubscribe();
    };
  }, [eventId]);

  const seatMetrics = computeSeatMetrics(
    liveEvent?.totalSeats,
    liveEvent?.registeredCount
  );

  return {
    liveEvent,
    ...seatMetrics,
    listenerError,
  };
}
