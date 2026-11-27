CREATE TABLE "classes" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "teacher_id" uuid NOT NULL CONSTRAINT "classes_teacher_id_users_id_fk" REFERENCES "users" ("id"),
  "name" varchar(80) NOT NULL,
  "name_key" varchar(80) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "classes_teacher_name" ON "classes" ("teacher_id", "name_key");
--> statement-breakpoint
ALTER TABLE "students" ADD COLUMN "class_id" uuid CONSTRAINT "students_class_id_classes_id_fk" REFERENCES "classes" ("id");
--> statement-breakpoint
ALTER TABLE "quizzes" ADD COLUMN "class_id" uuid CONSTRAINT "quizzes_class_id_classes_id_fk" REFERENCES "classes" ("id");
--> statement-breakpoint
CREATE TEMP TABLE quiz_class_backfill ON COMMIT DROP AS
SELECT id, teacher_id, btrim(regexp_replace(normalize(assigned_class, NFKC), '[[:space:]]+', ' ', 'g')) AS name
FROM quizzes WHERE assigned_class IS NOT NULL;
--> statement-breakpoint
INSERT INTO classes (teacher_id, name, name_key)
SELECT DISTINCT ON (teacher_id, class_key) teacher_id, class_name, class_key
FROM students ORDER BY teacher_id, class_key, deleted, class_name, id;
--> statement-breakpoint
INSERT INTO classes (teacher_id, name, name_key)
SELECT DISTINCT ON (teacher_id, lower(name)) teacher_id, left(name, 80), left(lower(name), 80)
FROM quiz_class_backfill WHERE name <> '' ORDER BY teacher_id, lower(name), id
ON CONFLICT DO NOTHING;
--> statement-breakpoint
UPDATE students s SET class_id = c.id FROM classes c
WHERE c.teacher_id = s.teacher_id AND c.name_key = s.class_key;
--> statement-breakpoint
UPDATE quizzes q SET class_id = c.id FROM quiz_class_backfill b
JOIN classes c ON c.teacher_id = b.teacher_id AND c.name_key = left(lower(b.name), 80)
WHERE q.id = b.id AND b.name <> '';
--> statement-breakpoint
ALTER TABLE students ALTER COLUMN class_id SET NOT NULL;
--> statement-breakpoint
CREATE INDEX students_class_id_idx ON students (class_id);
