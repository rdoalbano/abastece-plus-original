export class ApiError extends Error {
  constructor(message,status){super(message);this.status=status;}
}
export async function apiRequest(path,{method="GET",body,signal}={}) {
  let response;
  try {
    response=await fetch(path,{
      method,credentials:"same-origin",cache:"no-store",
      headers:{"X-Abastece-Request":"1",...(method!=="GET"&&method!=="HEAD"?{"Content-Type":"application/json"}:{})},
      body:method!=="GET"&&method!=="HEAD"?JSON.stringify(body??{}):undefined,
      signal:signal?AbortSignal.any([signal,AbortSignal.timeout(20000)]):AbortSignal.timeout(20000),
    });
  } catch(error) {
    if(signal?.aborted)throw error;
    throw new ApiError("Não foi possível conectar ao servidor. Confira a sua conexão e tente novamente.",0);
  }
  let data;
  try{data=await response.json();}catch{throw new ApiError(response.ok?"O servidor retornou uma resposta inválida.":"Não foi possível acessar o servidor.",response.status);}
  if(!response.ok){
    if(typeof window!=="undefined"&&((response.status===401 && !path.startsWith("/api/auth/"))||data?.code==="ACCOUNT_RESTRICTED"))window.dispatchEvent(new Event("abastece:session-check"));
    throw new ApiError(data?.error||"Não foi possível concluir a operação.",response.status);
  }
  return data;
}
