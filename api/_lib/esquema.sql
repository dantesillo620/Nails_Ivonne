-- Esquema de la base de datos (Postgres). Se aplica con `npm run db -- migrar`, que se puede
-- repetir: solo crea lo que falta.

create table if not exists categorias (
  id serial primary key,
  slug varchar(40) not null unique,
  nombre varchar(80) not null,
  orden integer not null default 0
);

create table if not exists trabajos (
  id serial primary key,
  codigo varchar(12) not null unique,
  titulo varchar(120) not null,
  alt varchar(255) not null,
  categoria_id integer references categorias (id) on delete set null on update cascade,
  destacado boolean not null default false,
  visible boolean not null default true,
  orden integer not null default 0,
  -- Ruta o URL sin el ancho ni la extensión: el sitio arma '<base>-480.webp'.
  imagen_base varchar(255) not null,
  imagen_ancho integer not null,
  imagen_alto integer not null,
  imagen_anchos varchar(60) not null,
  created timestamptz not null default now(),
  modified timestamptz not null default now()
);
create index if not exists trabajos_visible_orden on trabajos (visible, orden);

create table if not exists usuarios (
  id serial primary key,
  email varchar(190) not null unique,
  nombre varchar(80) not null,
  password varchar(255) not null,
  created timestamptz not null default now(),
  modified timestamptz not null default now()
);

create table if not exists citas (
  id serial primary key,
  nombre varchar(80) not null,
  telefono varchar(20) not null,
  fecha date not null,
  hora time not null,
  estado varchar(12) not null default 'pendiente'
    check (estado in ('pendiente', 'confirmada', 'cancelada')),
  nota text,
  -- Cuándo se mandó el recordatorio a Ivonne (una sola vez por cita).
  recordada timestamptz,
  created timestamptz not null default now(),
  modified timestamptz not null default now()
);
-- Un horario solo puede tener una cita activa: si dos clientas apartan al mismo tiempo,
-- la base rechaza la segunda. Las canceladas no ocupan.
create unique index if not exists citas_horario_activo on citas (fecha, hora) where estado <> 'cancelada';
create index if not exists citas_estado_fecha on citas (estado, fecha);
-- Diseño armado en el probador (/disena): forma, colores, estilo, acentos y pedrería.
alter table citas add column if not exists probador jsonb;
-- Fotos del diseño que ya trae pensado la clienta: [{"url", "ancho", "alto"}].
alter table citas add column if not exists referencias jsonb;
-- Cuándo le escribió Ivonne a la clienta para recordarle su cita (desde el panel).
alter table citas add column if not exists clienta_avisada timestamptz;

create table if not exists citas_trabajos (
  cita_id integer not null references citas (id) on delete cascade,
  trabajo_id integer not null references trabajos (id) on delete cascade,
  primary key (cita_id, trabajo_id)
);
create index if not exists citas_trabajos_trabajo on citas_trabajos (trabajo_id);

create table if not exists bloqueos (
  id serial primary key,
  fecha date not null,
  -- null: el día completo.
  hora time,
  motivo varchar(120),
  created timestamptz not null default now(),
  -- "nulls not distinct": tampoco se repite el bloqueo de día completo.
  constraint bloqueos_horario unique nulls not distinct (fecha, hora)
);

create table if not exists ajustes (
  clave varchar(60) primary key,
  valor jsonb not null,
  modified timestamptz not null default now()
);

create table if not exists push_suscripciones (
  id serial primary key,
  usuario_id integer not null references usuarios (id) on delete cascade on update cascade,
  endpoint varchar(500) not null unique,
  p256dh varchar(255) not null,
  auth varchar(255) not null,
  dispositivo varchar(255),
  created timestamptz not null default now()
);
create index if not exists push_suscripciones_usuario on push_suscripciones (usuario_id);

-- Teléfonos de clientas que pidieron avisos de su cita (Web Push), y qué recordatorios ya salieron.
create table if not exists avisos_clientas (
  id serial primary key,
  cita_id integer not null references citas (id) on delete cascade,
  endpoint varchar(500) not null,
  p256dh varchar(255) not null,
  auth varchar(255) not null,
  dia_antes timestamptz,
  horas_antes timestamptz,
  created timestamptz not null default now(),
  unique (cita_id, endpoint)
);
create index if not exists avisos_clientas_endpoint on avisos_clientas (endpoint);

-- Contadores con vencimiento: intentos de entrar al panel y solicitudes de cita por IP.
create table if not exists limites (
  clave varchar(80) primary key,
  cuenta integer not null,
  expira timestamptz not null
);
