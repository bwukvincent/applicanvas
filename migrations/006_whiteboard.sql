-- The circle became a whiteboard with one frame per company. The old places belong to the circle, so they start over.
-- company.x and company.y are now the top left corner of the frame. job.x and job.y are no longer used.
UPDATE company SET x = NULL, y = NULL;
UPDATE job SET x = NULL, y = NULL;
