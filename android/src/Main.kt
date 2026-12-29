package app.quipu.companion

import android.app.*
import android.os.Bundle
import android.content.*
import android.graphics.*
import android.graphics.drawable.GradientDrawable
import android.widget.*
import android.view.*
import android.provider.Settings

class Main:Activity(){
    lateinit var access:Button
    lateinit var status:TextView
    lateinit var panel:LinearLayout
    fun dp(n:Int)=(resources.displayMetrics.density*n).toInt()
    fun label(s:String,size:Int=15)=TextView(this).apply {
        text=s
        textSize=size.toFloat()
        setTextColor(Color.parseColor(if(size>19)"#FFF6FF" else "#D3C6D9"))
        setPadding(0,dp(10),0,dp(10))
        panel.addView(this)
    }
    fun button(s:String,fn:()->Unit)=Button(this).apply{
        text=s
        isAllCaps=false
        setTextColor(Color.parseColor("#27142D"))
        background=GradientDrawable().apply{setColor(Color.parseColor("#E4B5FC"));cornerRadius=dp(15).toFloat()}
        setOnClickListener{fn()}
        panel.addView(this,LinearLayout.LayoutParams(-1,dp(52)).apply{topMargin=dp(12)})
    }
    override fun onCreate(state:Bundle?){
        super.onCreate(state)
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        render()
    }
    fun render(){
        panel=LinearLayout(this).apply{
            orientation=LinearLayout.VERTICAL
            setPadding(dp(24),dp(42),dp(24),dp(52))
        }
        val root=ScrollView(this).apply{
            setBackgroundColor(Color.parseColor("#18101E"))
            addView(panel)
            setOnApplyWindowInsetsListener { v,i ->
                if(android.os.Build.VERSION.SDK_INT>=30){
                    val insets=i.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.ime())
                    v.setPadding(0,insets.top,0,insets.bottom)
                }
                i
            }
        }
        setContentView(root)
        panel.addView(ImageView(this).apply{setImageDrawable(applicationInfo.loadIcon(packageManager))},dp(64),dp(64))
        label("Quipu Companion",27).setTypeface(null,Typeface.BOLD)
        label("Los avisos llegan a Movimientos para tu revisión. Solo al confirmar se actualizan los saldos.")
        if(!prefs.contains("key")){
            label("1   Vincula este Android",20)
            label("En Quipu abre Movimientos → Conectar → Android. Genera y pega la clave privada. Cambia la dirección solo si tu Quipu no está en el sitio de siempre.")
            val site=EditText(this).apply{
                hint="Dirección de Quipu"
                setText(prefs.getString("host",DEFAULT_HOST))
                inputType=17
                isSingleLine=true
                panel.addView(this)
            }
            val field=EditText(this).apply{
                hint="Clave de Android"
                inputType=129
                isSaveEnabled=false
                importantForAutofill=View.IMPORTANT_FOR_AUTOFILL_NO
                panel.addView(this)
            }
            val msg=label("")
            lateinit var link:Button
            link=button("Probar y vincular"){
                val host=site.text.toString().trim().trimEnd('/')
                val key=field.text.toString().trim()
                if(!Regex("""https://[a-z0-9-]+(\.[a-z0-9-]+)+(:\d{1,5})?""").matches(host))
                    msg.text="Revisa la dirección de Quipu. Debe empezar por https://"
                else if(!Regex("[a-f0-9]{64}").matches(key))msg.text="Revisa la clave de Android."
                else {
                    link.isEnabled=false
                    msg.text="Verificando…"
                    worker.execute{
                        val result=runCatching{
                            val code=send(host,key,"wallet","QUIPU_CHECK")
                            if(code!=204)error("HTTP $code")
                            seal(key)
                        }
                        runOnUiThread{
                            link.isEnabled=true
                            result.onSuccess{
                                prefs.edit().putString("key",it).putString("host",host).apply()
                                field.setText("")
                                render()
                            }.onFailure{msg.text=when(it.message){
                                "HTTP 401"->"Quipu no reconoce esta clave. Genera una nueva y cópiala."
                                "HTTP 403"->"Esa clave no es de Android. Genérala en «Android · SMS y Google Wallet»."
                                "HTTP 503"->"Quipu no pudo consultar su base de datos. Inténtalo más tarde."
                                else->"Sin respuesta de Quipu ("+(it.message?:"error de red")+"). Revisa la conexión."
                            }}
                        }
                    }
                }
            }
        }else{
            label("Dispositivo vinculado",20)
            label("Envía a "+host.removePrefix("https://"))
            label("Android permite acceder a todas las notificaciones. Quipu filtra localmente las de Wallet y Mensajes de Google y envía solo datos de operaciones compatibles. No lee tu historial.")
            for((id,name) in listOf("wallet" to "Google Wallet","sms" to "SMS bancarios")){
                panel.addView(Switch(this).apply{
                    text=name
                    textSize=17f
                    minHeight=dp(56)
                    isChecked=prefs.getBoolean(id,false)
                    setOnCheckedChangeListener{_,on->prefs.edit().putBoolean(id,on).apply()}
                })
            }
            access=button("Permitir notificaciones"){startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))}
            status=label("")
            button("Abrir Movimientos"){startActivity(Intent(Intent.ACTION_VIEW,android.net.Uri.parse("$host/transactions")))}
            button("Desvincular este teléfono"){
                prefs.edit().clear().apply()
                render()
            }
            update()
        }
    }
    private fun update(){
        if(!prefs.contains("key")||!::access.isInitialized)return
        val ok=getSystemService(NotificationManager::class.java).isNotificationListenerAccessGranted(ComponentName(this,Alerts::class.java))
        access.text=if(ok)"Acceso activo · Administrar" else "Permitir acceso a notificaciones"
        status.text=prefs.getString("last","Aún no hay envíos. Activa los canales que quieras usar.")
    }
    override fun onResume(){super.onResume();update()}
}
