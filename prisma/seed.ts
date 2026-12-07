import { segToTime } from "../lib/duration";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { dvRut } from "../lib/rut";
// Cuenta administradora inicial (ya no está fija en el código). Después, el super administrador
// decide quién más es administrador desde la página (Administración → Administradores).
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || "admin@inacapmail.cl").trim().toLowerCase();
const prisma = new PrismaClient();


// RUT de ejemplo con dígito verificador válido (ej. 20111222 → "20111222-K").
const rutDe = (n: number) => `${n}-${dvRut(String(n))}`;

function daysAgo(n: number) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d;
}

async function main() {
  await prisma.bitacora.deleteMany();
  await prisma.alertEmailLog.deleteMany();
  await prisma.derivacion.deleteMany();
  await prisma.atencion.deleteMany();
  await prisma.materia.deleteMany();
  await prisma.student.deleteMany();
  await prisma.user.deleteMany();
  await prisma.carrera.deleteMany();

  // Catálogo de carreras (el administrador lo edita luego en Administración).
  await prisma.carrera.createMany({ data: [{ nombre: "Ingeniería Comercial" }, { nombre: "Psicología" }, { nombre: "Ingeniería en Telecomunicaciones" }] });

  // Usuario de prueba para iniciar sesión (correo institucional obligatorio).
  // Cuenta de administración (la única que puede crear coordinadores nuevos).
  await prisma.user.create({
    data: {
      nombre: "Administrador",
      email: ADMIN_EMAIL,
      password: await bcrypt.hash(process.env.ADMIN_PASSWORD || "admin2026", 10),
    },
  });
  // Cada coordinador solo ve a los estudiantes de las carreras que se le asignan.
  await prisma.user.create({
    data: {
      nombre: "Coord. Paula Vidal",
      email: "paula.vidal@inacapmail.cl",
      password: await bcrypt.hash("inacap2026", 10),
      carreras: { connect: [{ nombre: "Ingeniería Comercial" }, { nombre: "Psicología" }] },

    },
  });
  await prisma.user.create({
    data: {
      nombre: "Coord. Ana Fernández",
      email: "ana.fernandez@inacapmail.cl",
      password: await bcrypt.hash("inacap2026", 10),
      carreras: { connect: [{ nombre: "Ingeniería Comercial" }, { nombre: "Ingeniería en Telecomunicaciones" }] },
    },
  });
    await prisma.user.create({
    data: {
      nombre: "Administrador",
      email: ADMIN_EMAIL,
      password: await bcrypt.hash(process.env.ADMIN_PASSWORD || "admin2026", 10),
      esAdmin: true,
    },
  });

  const camila = await prisma.student.create({
    data: { rut: rutDe(20111222), nombre: "Camila Rojas Fuentes", matricula: "2022-0143", carrera: "Ingeniería Comercial", email: "camila.rojas@alumnos.cl",
      materias: { create: [
        { nombre: "Cálculo II", modalidad: "semipresencial", asistenciaMinima: 70, asistencia: 70, rendimiento: "bajo", evaluacionesPerdidas: 2 },
        { nombre: "Contabilidad", modalidad: "electiva", asistenciaMinima: 50, asistencia: 88, rendimiento: "medio", evaluacionesPerdidas: 0 },
        { nombre: "Marketing", modalidad: "online", rendimiento: "alto", evaluacionesPerdidas: 0 },
      ] } },
  });
  const matias = await prisma.student.create({
    data: { rut: rutDe(19876543), nombre: "Matías Sepúlveda León", matricula: "2021-0087", carrera: "Psicología", email: "matias.sepulveda@alumnos.cl",
      materias: { create: [{ nombre: "Psicología del Desarrollo – Sección B", asistencia: 94, rendimiento: "alto", evaluacionesPerdidas: 0 }] } },
  });
  const fernanda = await prisma.student.create({
    data: { rut: rutDe(21054321), nombre: "Fernanda Alarcón Díaz", matricula: "2023-0212", carrera: "Ingeniería Comercial", email: "fernanda.alarcon@alumnos.cl",
      materias: { create: [{ nombre: "Estadística", asistencia: 82, rendimiento: "medio", evaluacionesPerdidas: 1 }] } },
  });
  const valentina = await prisma.student.create({
    data: { rut: rutDe(20333444), nombre: "Valentina Muñoz Silva", matricula: "2022-0199", carrera: "Psicología", email: "valentina.munoz@alumnos.cl", abandono: true,
      materias: { create: [{ nombre: "Psicología Social", asistencia: 64, rendimiento: "bajo", evaluacionesPerdidas: 2 }] } },
  });

  await prisma.atencion.create({
    data: { studentRut: camila.rut, fecha: daysAgo(30), responsable: "Coord. Paula Vidal", tipo: "Académica", tema: "Bajo rendimiento en Cálculo II", duracion: segToTime(35 * 60), observaciones: "Se revisó plan de estudio y carga académica.", acuerdos: "Reforzar con tutorías los martes.", estado: "seguimiento", fechaSeguimientoComprometido: daysAgo(9), updatedAt: daysAgo(9) },
  });
  await prisma.atencion.create({
    data: { studentRut: camila.rut, fecha: daysAgo(3), responsable: "Coord. Paula Vidal", tipo: "Personal", tema: "Dificultades de organización de tiempo", duracion: segToTime(20 * 60), observaciones: "Estudiante compatibiliza trabajo y estudios.", estado: "abierto", fechaSeguimientoComprometido: daysAgo(-11) },
  });
  await prisma.atencion.create({
    data: { studentRut: matias.rut, fecha: daysAgo(18), responsable: "Coord. Paula Vidal", tipo: "Financiera", tema: "Consulta sobre beca", duracion: segToTime(15 * 60), observaciones: "Consulta directa sobre postulación a beca de excelencia.", estado: "cerrado", resueltoPrimerContacto: true, fechaCierre: daysAgo(18) },
  });
  const atFernanda = await prisma.atencion.create({
    data: { studentRut: fernanda.rut, fecha: daysAgo(5), responsable: "Coord. Ana Fernández", tipo: "Académica", tema: "Inasistencias reiteradas", duracion: segToTime(20 * 60), observaciones: "Persisten inasistencias, se deriva a psicosocial.", estado: "abierto", fechaSeguimientoComprometido: daysAgo(-2) },
  });
  await prisma.atencion.create({
    data: { studentRut: valentina.rut, fecha: daysAgo(60), responsable: "Coord. Paula Vidal", tipo: "Personal", tema: "Situación familiar compleja", duracion: segToTime(45 * 60), estado: "seguimiento", fechaSeguimientoComprometido: daysAgo(-20), seguimientoCumplido: false },
  });

  await prisma.derivacion.create({
    data: { studentRut: fernanda.rut, atencionId: atFernanda.id, area: "Área psicosocial", fecha: daysAgo(5), estado: "en-gestion", notas: "Derivada por inasistencias reiteradas y posible causa personal." },
  });

  // Bitácora de ejemplo para que el administrador vea cómo se ve.
  await prisma.bitacora.createMany({
    data: [
      { tipo: "estudiante", accion: "creó", titulo: `Nuevo estudiante: ${camila.nombre} (${camila.rut})`, detalle: "Carrera: Ingeniería Comercial", actorNombre: "Coord. Paula Vidal", actorEmail: "paula.vidal@inacapmail.cl", studentRut: camila.rut, studentNombre: camila.nombre, createdAt: daysAgo(31) },
      { tipo: "atencion", accion: "creó", titulo: `Nueva atención académica a ${camila.nombre} (${camila.rut})`, detalle: "Tema: Bajo rendimiento en Cálculo II", actorNombre: "Coord. Paula Vidal", actorEmail: "paula.vidal@inacapmail.cl", studentRut: camila.rut, studentNombre: camila.nombre, createdAt: daysAgo(30) },
      { tipo: "atencion", accion: "creó", titulo: `Nueva atención académica a ${fernanda.nombre} (${fernanda.rut})`, detalle: "Tema: Inasistencias reiteradas", actorNombre: "Coord. Ana Fernández", actorEmail: "ana.fernandez@inacapmail.cl", studentRut: fernanda.rut, studentNombre: fernanda.nombre, createdAt: daysAgo(5) },
    ],
  });

  console.log("Datos de ejemplo creados ✔");
}

main().finally(() => prisma.$disconnect());
