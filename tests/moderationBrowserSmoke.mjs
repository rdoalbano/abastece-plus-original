import assert from "node:assert/strict";
import {chromium} from "playwright-core";
import {existsSync} from "node:fs";
import {resolve} from "node:path";
import {createTestApp} from "./testDatabase.js";
import {setAdmin} from "../server/admin.js";
const {app,db}=await createTestApp({env:{},distPath:resolve("dist")});
const server=app.listen(0,"127.0.0.1");await new Promise(r=>server.once("listening",r));
const base="http://127.0.0.1:"+server.address().port;
let browser;
try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||(existsSync("/usr/bin/chromium")?"/usr/bin/chromium":undefined),headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
  const admin=await browser.newContext({viewport:{width:1400,height:900}});
  const user=await browser.newContext({viewport:{width:390,height:844}});
  const panel=await admin.newPage(),screen=await user.newPage(),errors=[];
  for(const page of [panel,screen]){
    page.on("pageerror",e=>errors.push(e.message));
    await page.route("https://fonts.googleapis.com/**",r=>r.fulfill({body:"",contentType:"text/css"}));
    await page.route("https://combustivelapi.com.br/**",r=>r.fulfill({json:{precos:{gasolina:{ce:6.30}},data_coleta:"2026-12-19"}}));
  }
  const password="senha longa teste navegador";
  for(const [ctx,username] of [[admin,"admin-moderador"],[user,"motorista-teste"]]){
    assert.equal((await ctx.request.post(base+"/api/auth/register",{headers:{"X-Abastece-Request":"1"},data:{username,password}})).status(),201);
  }
  await setAdmin(db,"admin-moderador",true);
  await panel.goto(base+"/admin");
  await panel.getByLabel("Usuário",{exact:true}).fill("admin-moderador");
  await panel.getByLabel("Senha",{exact:true}).fill(password);
  await panel.getByRole("button",{name:"Acessar painel"}).click();
  await panel.getByRole("button",{name:"Gerenciar usuários →"}).click();
  await panel.getByRole("heading",{name:"Usuários cadastrados"}).waitFor();
  const row=panel.getByRole("row").filter({hasText:"motorista-teste"});
  await row.getByRole("button",{name:"Gerenciar"}).click();
  const detail=panel.getByRole("region",{name:"Detalhes do usuário"});
  await detail.getByRole("heading",{name:"motorista-teste",exact:true}).waitFor();
  await screen.goto(base);await screen.getByRole("button",{name:"Minha conta",exact:true}).click();
  await screen.locator(".account-status-badge").filter({hasText:"Ativa"}).waitFor();
  async function act(button,reason,confirm,days){
    await detail.getByRole("button",{name:button,exact:true}).click();
    if(days)await detail.getByLabel("Duração da suspensão (dias)").fill(String(days));
    await detail.getByLabel("Motivo (visível ao usuário)",{exact:true}).fill(reason);
    await detail.getByRole("button",{name:confirm,exact:true}).click();
    await panel.getByText("Ação registrada com sucesso.",{exact:true}).waitFor();
  }
  async function login(){
    await screen.getByLabel("Nome de usuário",{exact:true}).fill("motorista-teste");
    await screen.getByLabel("Senha",{exact:true}).fill(password);
    await screen.getByRole("button",{name:"Entrar",exact:true}).click();
  }
  await act("Advertir","Primeira advertência de teste","Confirmar advertir");
  await row.getByText("Advertida",{exact:true}).waitFor();
  await screen.locator(".account-status-panel").getByRole("button",{name:"Atualizar",exact:true}).click();
  await screen.getByText("Primeira advertência de teste",{exact:true}).first().waitFor();
  if(process.env.MODERATION_SCREENSHOTS)await panel.screenshot({path:process.env.MODERATION_SCREENSHOTS+"/admin.png",fullPage:true});
  await panel.setViewportSize({width:390,height:844});
  assert.deepEqual(await panel.evaluate(()=>Array.from(document.querySelectorAll(".admin-layout,.admin-nav,.admin-workspace,.admin-records,.admin-detail")).filter(e=>e.getBoundingClientRect().right>innerWidth+1).map(e=>[e.className,e.getBoundingClientRect().right])),[]);assert.ok(await panel.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if(process.env.MODERATION_SCREENSHOTS)await panel.screenshot({path:process.env.MODERATION_SCREENSHOTS+"/admin-mobile.png",fullPage:true});
  await act("Suspender","Suspensão temporária de teste","Confirmar suspender",3);
  await row.getByText("Suspensa",{exact:true}).waitFor();
  await screen.reload();await login();
  await screen.getByText("Conta temporariamente suspensa",{exact:true}).waitFor();
  await screen.getByText("Suspensão temporária de teste",{exact:true}).first().waitFor();
  assert.equal(await screen.locator(".app-navigation").count(),0);
  assert.ok(await screen.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if(process.env.MODERATION_SCREENSHOTS)await screen.screenshot({path:process.env.MODERATION_SCREENSHOTS+"/user-suspended.png",fullPage:true});
  await act("Banir","Banimento de teste","Confirmar banir");
  await row.getByText("Banida",{exact:true}).waitFor();
  await screen.reload();await login();
  await screen.getByText("Conta banida",{exact:true}).waitFor();
  await act("Desbanir","Desbanimento de teste","Confirmar desbanir");
  await row.getByText("Ativa",{exact:true}).waitFor();
  await screen.reload();await login();await screen.locator(".app-navigation").waitFor();
  await detail.getByRole("button",{name:"Excluir definitivamente",exact:true}).click();
  await detail.getByLabel("Motivo (registro operacional)").fill("Exclusão de conta de teste");
  await detail.getByLabel("Digite o nome do usuário para confirmar: motorista-teste").fill("motorista-teste");
  await detail.getByLabel("Sua senha de administrador").fill(password);
  await detail.getByRole("button",{name:"Confirmar excluir definitivamente",exact:true}).click();
  await panel.getByText("Conta excluída definitivamente.",{exact:true}).waitFor();
  await row.waitFor({state:"detached"});
  await panel.getByRole("button",{name:"Registro de exclusões",exact:true}).click();
  await panel.getByText("Exclusão de conta de teste",{exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  console.log("Moderação no navegador: lista, advertência e visualização pelo usuário, suspensão, banimento, desbanimento, exclusão, histórico e mobile OK.");
}finally{await browser?.close();await new Promise(r=>server.close(r));await db.close();}
