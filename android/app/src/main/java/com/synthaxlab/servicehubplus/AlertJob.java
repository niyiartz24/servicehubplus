package com.synthaxlab.servicehubplus;
import android.app.job.*;
import android.content.*;
import java.util.concurrent.atomic.AtomicBoolean;

public class AlertJob extends JobService {
    static final int ID=4120;
    static void schedule(Context c){
        JobScheduler scheduler=c.getSystemService(JobScheduler.class);
        if(scheduler.getPendingJob(ID)==null)
            scheduler.schedule(new JobInfo.Builder(ID,new ComponentName(c,AlertJob.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true)
                .setPeriodic(60*60*1000L).build());
    }
    static boolean testLater(Context c){
        JobInfo job=new JobInfo.Builder(ID+1,new ComponentName(c,AlertJob.class))
            .setMinimumLatency(60000L).setOverrideDeadline(120000L).build();
        return c.getSystemService(JobScheduler.class).schedule(job)==JobScheduler.RESULT_SUCCESS;
    }
    private final AtomicBoolean stopped = new AtomicBoolean();
    @Override public boolean onStartJob(JobParameters params){
        if(params.getJobId()==ID+1){Alerts.sample(this,true);return false;}
        stopped.set(false);
        Alerts.queue.execute(()->{try {Alerts.poll(this);} finally {if(!stopped.get())jobFinished(params,false);}});
        return true;
    }
    @Override public boolean onStopJob(JobParameters params){stopped.set(true);return false;}
}
