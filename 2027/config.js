// Endereço do projeto e chave pública. A chave pública pode aparecer no site: quem protege os dados são as regras do banco.
// Nunca colocar aqui a chave secreta (secret / service_role).
window.CR_CONFIG = { url: 'https://dalvdhjhqsflkqvxvvxj.supabase.co', chave: 'sb_publishable_fEyplxwhiVQ9Pbarqh8rQg_dwYGRiK1', teste: true,
  // Programa que lê a foto da nota. Só atende quem está logado; sem este endereço, o gasto é preenchido à mão.
  leitura: 'https://script.google.com/macros/s/AKfycbwj_mABG2G0RGzTTabGH_DOGTYdRViR79jMtudHqtieEpdJrdBC31YqHS36vf_vgKrK_Q/exec',
  // Programa que cria o rascunho no Gmail de quem está logado. Nunca envia. Sem este endereço, fica só o copiar e colar.
  rascunho: 'https://script.google.com/macros/s/AKfycbxjBC0N-J7C0xDLa6oT98q32yF2sPaSZ0gEIXVrtABhlT70veB4NAWH2bbMVEWeAwLL/exec',
  // Consulta gratuita do CNPJ da loja. Só avisa; sem este endereço, nada é consultado.
  consulta: 'https://api.cnpja.com/v2/establishments/' };
