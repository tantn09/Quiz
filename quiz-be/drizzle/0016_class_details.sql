ALTER TABLE "classes" ADD COLUMN "school" varchar(200);
--> statement-breakpoint
ALTER TABLE "classes" ADD COLUMN "created_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "classes" ALTER COLUMN "created_at" SET DEFAULT now();
--> statement-breakpoint
UPDATE "classes" SET "school" = NULLIF(btrim("users"."workplace"), '')
FROM "users" WHERE "classes"."teacher_id" = "users"."id";
--> statement-breakpoint
CREATE UNIQUE INDEX "student_class_identity" ON "students" ("class_id", "name_key");
--> statement-breakpoint
DROP INDEX "student_identity";
--> statement-breakpoint
DROP INDEX "students_class_id_idx";
