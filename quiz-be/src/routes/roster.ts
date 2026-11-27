import { createHash, randomBytes } from "node:crypto";
import ExcelJS from "exceljs";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { and, count, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { requireTeacherAccess } from "../auth.js";
import { db } from "../db/index.js";
import { accessRequests, classes, quizzes, students, submissions, users } from "../db/schema.js";

const clean = (value: string) => value.normalize("NFKC").trim().replace(/\s+/g, " ");
export const identityKey = (value: string) => clean(value).toLocaleLowerCase("vi");
const nameInput = z.string().transform(clean).pipe(z.string().min(1).max(160));
const classNameInput = z.string().transform(clean).pipe(z.string().min(1).max(80));
const classInput = z.object({ name: classNameInput, school: z.string().transform(clean).pipe(z.string().max(200)).optional() });
const studentInput = z.object({ name: nameInput, classId: z.string().uuid() });
const studentCreateInput = z.union([studentInput, z.object({ classId: z.string().uuid(), names: z.array(nameInput).min(1).max(100) })]);
const duplicateStudent = new Error("duplicate_student");
const idInput = z.object({ id: z.string().uuid() });
const upload = z.object({ filename: z.string().regex(/\.xlsx$/i), data: z.string().max(2_800_000), confirm: z.boolean().default(false) });
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const headers = ["Họ và tên", "Lớp"];
const identity = (teacherId: string, name: string, classroom: typeof classes.$inferSelect) => ({
  teacherId, name, nameKey: identityKey(name), classId: classroom.id, className: classroom.name, classKey: classroom.nameKey,
});

async function findClass(teacherId: string, classId?: string) {
  if (!classId) return;
  const [classroom] = await db.select().from(classes).where(and(eq(classes.id, classId), eq(classes.teacherId, teacherId)));
  return classroom;
}
const owner = (user: { role: string; id: string }) => user.role === "admin" ? undefined : eq(quizzes.teacherId, user.id);
const rosterFields = { id: students.id, name: students.name, classId: students.classId, className: students.className, nameKey: students.nameKey };

const rosterQuery = z.object({ teacherId: z.string().uuid().optional(), classId: z.string().uuid().optional() });

async function resolveRosterOwner(request: FastifyRequest, reply: FastifyReply) {
  const query = rosterQuery.safeParse(request.query);
  if (!query.success) { reply.code(400).send({ error: "invalid_request" }); return; }
  const user = request.authUser!;
  const teacherId = query.data.teacherId;
  if (!teacherId || teacherId === user.id) return user.id;
  if (user.role !== "admin") { reply.code(403).send({ error: "forbidden" }); return; }
  const [teacher] = await db.select({ id: users.id }).from(users).where(and(eq(users.id, teacherId), eq(users.role, "teacher")));
  if (!teacher) { reply.code(404).send({ error: "teacher_not_found" }); return; }
  return teacher.id;
}

export async function rosterRoutes(app: FastifyInstance) {
  const protectedRoute = { preHandler: [requireTeacherAccess] };
  app.get("/teacher/classes", protectedRoute, async (request, reply) => {
    const teacherId = await resolveRosterOwner(request, reply);
    if (!teacherId) return;
    const rows = await db.select({ id: classes.id, name: classes.name, school: classes.school, createdAt: classes.createdAt, studentCount: count(students.id) })
      .from(classes).leftJoin(students, and(eq(students.classId, classes.id), eq(students.deleted, false)))
      .where(eq(classes.teacherId, teacherId)).groupBy(classes.id).orderBy(classes.name);
    return { classes: rows };
  });

  app.post("/teacher/classes", protectedRoute, async (request, reply) => {
    const body = classInput.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: "invalid_request" });
    const teacherId = await resolveRosterOwner(request, reply);
    if (!teacherId) return;
    const [profile] = body.data.school ? [] : await db.select({ workplace: users.workplace }).from(users).where(eq(users.id, teacherId));
    const school = body.data.school || profile?.workplace || null;
    const [classroom] = await db.insert(classes).values({ teacherId, name: body.data.name, nameKey: identityKey(body.data.name), school })
      .onConflictDoNothing().returning({ id: classes.id, name: classes.name, school: classes.school, createdAt: classes.createdAt });
    if (!classroom) return reply.code(409).send({ error: "duplicate_class" });
    return reply.code(201).send({ classroom: { ...classroom, studentCount: 0 } });
  });

  app.put("/teacher/classes/:id", protectedRoute, async (request, reply) => {
    const params = idInput.safeParse(request.params);
    const body = classInput.safeParse(request.body);
    if (!params.success || !body.success) return reply.code(400).send({ error: "invalid_request" });
    const teacherId = await resolveRosterOwner(request, reply);
    if (!teacherId) return;
    const nameKey = identityKey(body.data.name);
    try {
      const classroom = await db.transaction(async (tx) => {
        const [updated] = await tx.update(classes).set({
          name: body.data.name, nameKey, school: body.data.school || null,
        }).where(and(eq(classes.id, params.data.id), eq(classes.teacherId, teacherId))).returning();
        if (!updated) return;
        await tx.update(students).set({ className: updated.name, classKey: updated.nameKey }).where(eq(students.classId, updated.id));
        return updated;
      });
      if (!classroom) return reply.code(404).send({ error: "class_not_found" });
      return { classroom };
    } catch (error) {
      if ((error as { code?: string; cause?: { code?: string } }).code === "23505" ||
          (error as { cause?: { code?: string } }).cause?.code === "23505") return reply.code(409).send({ error: "duplicate_class" });
      throw error;
    }
  });

  app.delete("/teacher/classes/:id", protectedRoute, async (request, reply) => {
    const params = idInput.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ error: "invalid_request" });
    const teacherId = await resolveRosterOwner(request, reply);
    if (!teacherId) return;
    try {
      const [removed] = await db.delete(classes).where(and(eq(classes.id, params.data.id), eq(classes.teacherId, teacherId))).returning({ id: classes.id });
      return reply.code(removed ? 204 : 404).send();
    } catch (error) {
      if ((error as { code?: string; cause?: { code?: string } }).code === "23503" ||
          (error as { cause?: { code?: string } }).cause?.code === "23503") return reply.code(409).send({ error: "class_in_use" });
      throw error;
    }
  });

  app.get("/teacher/students", protectedRoute, async (request, reply) => {
    const teacherId = await resolveRosterOwner(request, reply);
    if (!teacherId) return;
    const { classId } = rosterQuery.parse(request.query);
    if (classId && !await findClass(teacherId, classId)) return reply.code(404).send({ error: "class_not_found" });
    return { students: await db.select({ ...rosterFields, className: classes.name }).from(students).innerJoin(classes, eq(classes.id, students.classId)).where(and(eq(students.teacherId, teacherId), eq(students.deleted, false), classId ? eq(students.classId, classId) : undefined)).orderBy(classes.name, students.name) };
  });

  app.post("/teacher/students", protectedRoute, async (request, reply) => {
    const body = studentCreateInput.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: "invalid_request" });
    const teacherId = await resolveRosterOwner(request, reply);
    if (!teacherId) return;
    const classroom = await findClass(teacherId, body.data.classId);
    if (!classroom) return reply.code(404).send({ error: "class_not_found" });
    const names = "names" in body.data ? body.data.names : [body.data.name];
    const records = names.map((name) => identity(teacherId, name, classroom)).sort((a, b) => a.nameKey.localeCompare(b.nameKey, "vi"));
    if (new Set(records.map(({ nameKey }) => nameKey)).size !== records.length) {
      return reply.code(409).send({ error: "duplicate_student" });
    }
    try {
      const added = await db.transaction(async (tx) => {
        const rows = await tx.insert(students).values(records).onConflictDoUpdate({
          target: [students.classId, students.nameKey],
          set: { name: sql`excluded.name`, className: classroom.name, classId: classroom.id, deleted: false },
          setWhere: eq(students.deleted, true),
        }).returning(rosterFields);
        if (rows.length !== records.length) throw duplicateStudent;
        return rows;
      });
      return reply.code(201).send("names" in body.data ? { students: added } : { student: added[0] });
    } catch (error) {
      if (error === duplicateStudent) return reply.code(409).send({ error: "duplicate_student" });
      throw error;
    }
  });

  app.put("/teacher/students/:id", protectedRoute, async (request, reply) => {
    const params = idInput.safeParse(request.params);
    const body = studentInput.safeParse(request.body);
    if (!params.success || !body.success) return reply.code(400).send({ error: "invalid_request" });
    const teacherId = await resolveRosterOwner(request, reply);
    if (!teacherId) return;
    const classroom = await findClass(teacherId, body.data.classId);
    if (!classroom) return reply.code(404).send({ error: "class_not_found" });
    try {
      const [student] = await db.update(students).set(identity(teacherId, body.data.name, classroom)).where(and(eq(students.id, params.data.id), eq(students.teacherId, teacherId), eq(students.deleted, false))).returning(rosterFields);
      return student ? { student } : reply.code(404).send({ error: "not_found" });
    } catch (error) {
      if ((error as { code?: string }).code === "23505") return reply.code(409).send({ error: "duplicate_student" });
      throw error;
    }
  });

  app.delete("/teacher/students/:id", protectedRoute, async (request, reply) => {
    const params = idInput.safeParse(request.params);
    if (!params.success) return reply.code(400).send({ error: "invalid_request" });
    const teacherId = await resolveRosterOwner(request, reply);
    if (!teacherId) return;
    const [student] = await db.update(students).set({ deleted: true }).where(and(eq(students.id, params.data.id), eq(students.teacherId, teacherId), eq(students.deleted, false))).returning({ id: students.id });
    return reply.code(student ? 204 : 404).send();
  });

  app.get("/teacher/students/template.xlsx", protectedRoute, async (_request, reply) => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Học sinh");
    sheet.addRow(headers.slice(0, 1)).font = { bold: true };
    sheet.getColumn(1).width = 35;
    return reply.type("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet").header("Content-Disposition", 'attachment; filename="hoc-sinh-mau.xlsx"').send(Buffer.from(await workbook.xlsx.writeBuffer()));
  });

  app.post("/teacher/students/import", { ...protectedRoute, bodyLimit: 3_000_000 }, async (request, reply) => {
    const teacherId = await resolveRosterOwner(request, reply);
    if (!teacherId) return;
    const classroom = await findClass(teacherId, rosterQuery.parse(request.query).classId);
    if (!classroom) return reply.code(404).send({ error: "class_not_found" });
    const body = upload.safeParse(request.body);
    const bytes = body.success ? Buffer.from(body.data.data, "base64") : Buffer.alloc(0);
    const invalid = () => reply.code(400).send({ errors: [{ row: 0, message: "Chỉ nhận file .xlsx hợp lệ tối đa 2 MB." }] });
    if (!body.success || bytes.length > 2_000_000 || bytes.toString("ascii", 0, 2) !== "PK") return invalid();
    const workbook = new ExcelJS.Workbook();
    try { await workbook.xlsx.load(bytes as unknown as Parameters<typeof workbook.xlsx.load>[0]); } catch { return invalid(); }
    const sheet = workbook.getWorksheet("Học sinh");
    const secondHeader = sheet?.getRow(1).getCell(2).text;
    if (!sheet || sheet.getRow(1).getCell(1).text !== headers[0] || (secondHeader && secondHeader !== headers[1]) || sheet.rowCount > 5001) {
      return reply.code(400).send({ errors: [{ row: 1, message: "Dùng đúng file mẫu và tối đa 5.000 dòng học sinh." }] });
    }
    const existing = await db.select().from(students).where(and(eq(students.classId, classroom.id), eq(students.deleted, false)));
    const seen = new Set(existing.map((student) => student.nameKey));
    const errors: { row: number; message: string }[] = [];
    const rows: ReturnType<typeof identity>[] = [];
    sheet.eachRow((row, index) => {
      if (index === 1) return;
      const [name, className] = [row.getCell(1).value, row.getCell(2).value];
      if (name == null && className == null) return;
      const input = nameInput.safeParse(name);
      if (!input.success) { errors.push({ row: index, message: "Điền họ tên, không dùng công thức." }); return; }
      if (secondHeader || className != null) {
        const label = typeof className === "number" ? String(className) : className;
        if (typeof label !== "string" || identityKey(label) !== classroom.nameKey) {
          errors.push({ row: index, message: "Học sinh không thuộc lớp đang chọn." }); return;
        }
      }
      const record = identity(teacherId, input.data, classroom);
      const key = record.nameKey;
      if (seen.has(key)) { errors.push({ row: index, message: "Họ tên bị trùng trong lớp." }); return; }
      seen.add(key);
      rows.push(record);
    });
    if (errors.length || !rows.length) return reply.code(400).send({ count: rows.length, errors: errors.length ? errors : [{ row: 0, message: "File chưa có học sinh." }] });
    if (body.data.confirm) {
      try {
        await db.transaction(async (tx) => {
          for (const row of rows) {
            const inserted = await tx.insert(students).values(row).onConflictDoUpdate({ target: [students.classId, students.nameKey], set: { name: row.name, className: row.className, classId: row.classId, deleted: false }, setWhere: eq(students.deleted, true) }).returning({ id: students.id });
            if (!inserted.length) throw new Error("duplicate_student");
          }
        });
      } catch (error) {
        if (error instanceof Error && error.message === "duplicate_student") return reply.code(409).send({ errors: [{ row: 0, message: "Danh sách đã thay đổi. Hãy xem trước lại." }] });
        throw error;
      }
    }
    return { count: rows.length };
  });

  app.get("/teacher/quizzes/:id/roster", protectedRoute, async (request, reply) => {
    const params = idInput.safeParse(request.params);
    if (!params.success) return reply.code(400).send();
    const [quiz] = await db.select().from(quizzes).where(and(eq(quizzes.id, params.data.id), owner(request.authUser!), ne(quizzes.status, "deleted")));
    if (!quiz) return reply.code(404).send();
    const members = quiz.classId ? await db.select(rosterFields).from(students).where(and(eq(students.teacherId, quiz.teacherId), eq(students.classId, quiz.classId), eq(students.deleted, false))).orderBy(students.name) : [];
    const attempts = await db.select({ studentId: submissions.studentId, nameKey: submissions.studentNameKey }).from(submissions).where(and(eq(submissions.quizId, quiz.id), quiz.assignedClass ? eq(submissions.studentClassKey, identityKey(quiz.assignedClass)) : undefined));
    const requests = await db.select({ id: accessRequests.id, name: accessRequests.name, status: accessRequests.status }).from(accessRequests).where(eq(accessRequests.quizId, quiz.id)).orderBy(accessRequests.name);
    return { assignedClass: quiz.assignedClass, count: members.length, notStarted: members.filter((member) => !attempts.some((attempt) => attempt.studentId ? attempt.studentId === member.id : attempt.nameKey === member.nameKey)), requests };
  });

  app.patch("/teacher/access-requests/:id", protectedRoute, async (request, reply) => {
    const params = idInput.safeParse(request.params);
    const body = z.object({ status: z.enum(["approved", "rejected"]) }).safeParse(request.body);
    if (!params.success || !body.success) return reply.code(400).send();
    const status = body.data.status;
    const result = await db.transaction(async (tx) => {
      const [row] = await tx.select({ item: accessRequests, quiz: quizzes }).from(accessRequests).innerJoin(quizzes, eq(quizzes.id, accessRequests.quizId)).where(and(eq(accessRequests.id, params.data.id), owner(request.authUser!), ne(quizzes.status, "deleted"))).for("update", { of: accessRequests });
      if (!row || !row.quiz.classId) return 404;
      if (row.item.status === status) return 200;
      if (row.item.status !== "pending") return 409;
      if (status === "approved") {
        const [classroom] = await tx.select().from(classes).where(and(eq(classes.id, row.quiz.classId), eq(classes.teacherId, row.quiz.teacherId)));
        if (!classroom) return 404;
        await tx.insert(students).values(identity(row.quiz.teacherId, row.item.name, classroom)).onConflictDoUpdate({
          target: [students.classId, students.nameKey], set: { deleted: false }, setWhere: eq(students.deleted, true),
        });
      }
      await tx.update(accessRequests).set({ status }).where(eq(accessRequests.id, row.item.id));
      return 200;
    });
    return reply.code(result).send({ status: result === 200 ? status : undefined });
  });

  app.post("/public/quizzes/:token/access-requests", async (request, reply) => {
    const params = z.object({ token: z.string().min(20).max(80) }).safeParse(request.params);
    const body = z.object({ name: nameInput }).safeParse(request.body);
    if (!params.success || !body.success) return reply.code(400).send();
    const [quiz] = await db.select().from(quizzes).where(eq(quizzes.linkToken, params.data.token));
    if (!quiz?.classId || quiz.status !== "active" || (quiz.linkExpiresAt && quiz.linkExpiresAt <= new Date())) return reply.code(410).send();
    const nameKey = identityKey(body.data.name);
    const members = await db.select({ nameKey: students.nameKey }).from(students).where(and(eq(students.teacherId, quiz.teacherId), eq(students.classId, quiz.classId), eq(students.deleted, false)));
    if (!members.length || members.some((member) => member.nameKey === nameKey)) return reply.code(409).send({ error: "can_start" });
    const receipt = randomBytes(32).toString("base64url");
    const [item] = await db.insert(accessRequests).values({ quizId: quiz.id, name: body.data.name, nameKey, receiptHash: hash(receipt) }).onConflictDoNothing().returning({ id: accessRequests.id });
    return item ? reply.code(201).send({ receipt, status: "pending" }) : reply.code(409).send({ error: "request_exists" });
  });

  app.get("/public/quizzes/:token/access-request", async (request, reply) => {
    const params = z.object({ token: z.string().min(20).max(80) }).safeParse(request.params);
    const receipt = request.headers["x-request-receipt"];
    if (!params.success || typeof receipt !== "string" || !/^[\w-]{43}$/.test(receipt)) return reply.code(404).send();
    const [item] = await db.select({ status: accessRequests.status }).from(accessRequests).innerJoin(quizzes, eq(quizzes.id, accessRequests.quizId)).where(and(eq(quizzes.linkToken, params.data.token), eq(accessRequests.receiptHash, hash(receipt))));
    return item ?? reply.code(404).send();
  });
}
