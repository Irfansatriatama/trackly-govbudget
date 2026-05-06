-- Creator is represented by Meeting.createdById, not MeetingAttendee rows.
DELETE FROM "MeetingAttendee" AS ma
USING "Meeting" AS m
WHERE ma."meetingId" = m."id" AND ma."userId" = m."createdById";
