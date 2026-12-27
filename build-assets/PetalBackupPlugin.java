package com.wawa.cyclebuddy.recovery;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name="PetalBackup")
public final class PetalBackupPlugin extends Plugin {
    @PluginMethod
    public void exportJson(PluginCall call) {
        String json=call.getString("json");
        if(json==null || json.getBytes(StandardCharsets.UTF_8).length > 10*1024*1024) {
            call.reject("Invalid backup"); return;
        }
        Intent intent=new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("application/json");
        intent.putExtra(Intent.EXTRA_TITLE,call.getString("filename","petal-cycle-backup.json"));
        startActivityForResult(call,intent,"exportResult");
    }
    @ActivityCallback
    private void exportResult(PluginCall call,ActivityResult result) {
        if(call==null) return;
        JSObject output=new JSObject();
        if(result.getResultCode()!=Activity.RESULT_OK) {output.put("saved",false);call.resolve(output);return;}
        Intent data=result.getData();
        Uri uri=data==null?null:data.getData();
        if(uri==null) {call.reject("No document selected");return;}
        try(OutputStream stream=getContext().getContentResolver().openOutputStream(uri,"wt")) {
            if(stream==null)throw new IllegalStateException("No output stream");
            stream.write(call.getString("json").getBytes(StandardCharsets.UTF_8));stream.flush();
        } catch(Exception e) {call.reject("Could not save backup");return;}
        output.put("saved",true);call.resolve(output);
    }
}
