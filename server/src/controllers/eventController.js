import { getAdminDb } from '../config/firebaseAdmin.js';
import {
  assignVolunteerToEvent,
  cancelEvent,
  createEvent,
  getEventById,
  listOrganizerEvents,
  listPublishedEvents,
  publishEvent,
  removeVolunteerFromEvent,
  updateEvent,
} from '../services/eventService.js';

export function createEventController({ dbProvider = getAdminDb } = {}) {
  async function handleCreateEvent(req, res, next) {
    try {
      const event = await createEvent(req.body, req.user, dbProvider());
      return res.status(201).json({
        success: true,
        message: 'Event created successfully.',
        event,
      });
    } catch (error) {
      return next(error);
    }
  }

  async function handleListPublishedEvents(req, res, next) {
    try {
      const events = await listPublishedEvents(req.query, dbProvider());
      return res.status(200).json({
        success: true,
        count: events.length,
        events,
      });
    } catch (error) {
      return next(error);
    }
  }

  async function handleListOrganizerEvents(req, res, next) {
    try {
      const events = await listOrganizerEvents(
        req.user.uid,
        req.query,
        dbProvider()
      );
      return res.status(200).json({
        success: true,
        count: events.length,
        events,
      });
    } catch (error) {
      return next(error);
    }
  }

  async function handleGetEventById(req, res, next) {
    try {
      const event = await getEventById(req.params.id, req.user, dbProvider());
      return res.status(200).json({
        success: true,
        event,
      });
    } catch (error) {
      return next(error);
    }
  }

  async function handleUpdateEvent(req, res, next) {
    try {
      const event = await updateEvent(
        req.params.id,
        req.body,
        req.user,
        dbProvider()
      );
      return res.status(200).json({
        success: true,
        message: 'Event updated successfully.',
        event,
      });
    } catch (error) {
      return next(error);
    }
  }

  async function handlePublishEvent(req, res, next) {
    try {
      const event = await publishEvent(req.params.id, req.user, dbProvider());
      return res.status(200).json({
        success: true,
        message: 'Event published successfully.',
        event,
      });
    } catch (error) {
      return next(error);
    }
  }

  async function handleCancelEvent(req, res, next) {
    try {
      const event = await cancelEvent(req.params.id, req.user, dbProvider());
      return res.status(200).json({
        success: true,
        message: 'Event cancelled successfully.',
        event,
      });
    } catch (error) {
      return next(error);
    }
  }

  async function handleAssignVolunteer(req, res, next) {
    try {
      const event = await assignVolunteerToEvent(
        req.params.id,
        req.body?.email,
        req.user,
        dbProvider()
      );
      return res.status(200).json({
        success: true,
        message: 'Volunteer assigned to event.',
        event,
      });
    } catch (error) {
      return next(error);
    }
  }

  async function handleRemoveVolunteer(req, res, next) {
    try {
      const event = await removeVolunteerFromEvent(
        req.params.id,
        req.params.volunteerUid,
        req.user,
        dbProvider()
      );
      return res.status(200).json({
        success: true,
        message: 'Volunteer removed from event.',
        event,
      });
    } catch (error) {
      return next(error);
    }
  }

  return {
    handleCreateEvent,
    handleListPublishedEvents,
    handleListOrganizerEvents,
    handleGetEventById,
    handleUpdateEvent,
    handlePublishEvent,
    handleCancelEvent,
    handleAssignVolunteer,
    handleRemoveVolunteer,
  };
}
