-- Host switch: only signed-in accounts may join, vote or submit in the room.
ALTER TABLE "channels" ADD COLUMN "require_sign_in" BOOLEAN NOT NULL DEFAULT false;
