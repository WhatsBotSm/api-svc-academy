// GET /sesion: lo que academy entiende del token (sirve para depurar el front y la integración).
export const describirSesion = (user) => ({ ...user, tiene_perfil_alumno: user.rol === 'ALUMNO' ? !!user.id_alumno : null })
